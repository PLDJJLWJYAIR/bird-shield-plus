'use strict';
importScripts('rules.js');
importScripts('local-model.js');

// History updates are serialized across tabs and only receive hashes.
const store = chrome.storage.local;
let index;
let queue = Promise.resolve();
const recordKey = fp => 'seen:' + fp.author + ':' + fp.post;
async function historyOp(request) {
  if (request.type === 'resetFeedback') {
    await store.remove(['feedbackProfile']);
    await store.set({feedbackReset: Date.now()});
    return true;
  }
  if (request.type === 'feedback') {
    const {post, action, keys} = request;
    if (!post || !['less','miss','undo'].includes(action)) return false;
    const now = Date.now();
    const {feedbackProfile} = await store.get(['feedbackProfile']);
    const weights = {...(feedbackProfile?.weights || {})};
    const recent = Array.isArray(feedbackProfile?.recent) ? [...feedbackProfile.recent] : [];
    const idx = recent.findIndex(r => r.post === post);
    if (idx >= 0) {
      const old = recent.splice(idx, 1)[0];
      for (const k of old.keys || []) {
        if (!weights[k]) continue;
        const next = {...weights[k]};
        next[old.action] = Math.max(0, (next[old.action] || 0) - 1);
        if (!next.less && !next.miss) delete weights[k];
        else weights[k] = next;
      }
    }
    if ((action === 'less' || action === 'miss') && Array.isArray(keys)) {
      const cleanKeys = [...new Set(keys.filter(k => typeof k === 'string' && k))].slice(0, 8);
      if (cleanKeys.length) {
        for (const k of cleanKeys) {
          const prev = weights[k] || {less: 0, miss: 0, at: now};
          weights[k] = {...prev, [action]: (prev[action] || 0) + 1, at: now};
        }
        recent.push({post: String(post), action, keys: cleanKeys, at: now});
      }
    }
    const entries = Object.entries(weights);
    if (entries.length > 200) {
      entries.sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
      for (const [k] of entries.slice(0, entries.length - 200)) delete weights[k];
    }
    await store.set({feedbackProfile: {weights, recent: recent.slice(-100)}});
    return true;
  }
  if (request.type === 'trends') {
    const now = Date.now();
    const {recentTopics = []} = await store.get(['recentTopics']);
    const rows = recentTopics.filter(x => now >= x.at && now-x.at < Feather.trendWindow);
    let changed = rows.length !== recentTopics.length;
    for (const item of request.items) {
      const {author,post,keys} = item;
      const strongKeys = Array.isArray(item.strongKeys) ? item.strongKeys : [];
      const promo = Number.isInteger(item.promo) ? item.promo : 1;
      const rec = !!item.rec;
      const old = rows.find(x=>x.post === post);
      if (old) {
        // Re-rendering or expanding the same post must not refresh its age.
        const merged = [...new Set([...old.keys,...keys])].slice(0,8);
        const oldStrong = Array.isArray(old.strongKeys) ? old.strongKeys : [];
        const mergedStrong = [...new Set([...oldStrong,...strongKeys])].slice(0,8);
        const nextPromo = Math.max(old.promo === undefined ? 1 : old.promo, promo);
        const nextRec = (old.rec === undefined ? true : !!old.rec) || rec;
        if (merged.length === old.keys.length &&
            mergedStrong.length === oldStrong.length &&
            nextPromo === (old.promo === undefined ? 1 : old.promo) &&
            nextRec === (old.rec === undefined ? true : !!old.rec)) continue;
        old.keys = merged;
        if (mergedStrong.length || Array.isArray(old.strongKeys)) old.strongKeys = mergedStrong;
        old.promo = nextPromo;
        old.rec = nextRec;
      } else {
        rows.push({author,post,keys,strongKeys,promo,rec,at:now});
      }
      changed = true;
    }
    if (changed) await store.set({recentTopics:rows.slice(-400)});
    return true;
  }
  if (!index) {
    index = Object.entries(await store.get(null))
      .filter(([key]) => key.startsWith('seen:'))
      .map(([,val]) => val).sort((a,b) => a.at-b.at);
  }
  if (request.type === 'clear') {
    await store.remove([...index.map(recordKey),'recentTopics']);
    index = [];
    await store.set({cleared: Date.now()});
    return true;
  }
  const now = Date.now();
  const expired = [];
  while (index.length && now-index[0].at > Feather.week) expired.push(recordKey(index.shift()));
  const next = {};
  const matches = request.items.map(fp => {
    const last = index.at(-1), first = index[0];
    const match = Feather.remember(index, fp, now);
    if (last !== index.at(-1)) {
      const entry = index.at(-1);
      next[recordKey(entry)] = entry;
      if (first && first !== index[0]) expired.push(recordKey(first));
    }
    return match;
  });
  if (expired.length) await store.remove(expired);
  if (Object.keys(next).length) await store.set(next);
  return matches;
}

chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (request.type === 'localModel') {
    // Only this transient path receives visible text. Never enqueue it for storage.
    LocalModel.score(request.text).then(reply,()=>reply(null));
    return true;
  }
  if (!['clear','match','trends','feedback','resetFeedback'].includes(request.type)) return;
  queue = queue.then(() => historyOp(request)).then(reply, () => {
    index = null;
    reply(null);
  });
  return true;
});
