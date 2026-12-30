(() => {
  'use strict';
  const POST = 'article[data-testid="tweet"]';
  const UI = '[data-qy-ui]';
  const dirty = new Set();
  const states = new WeakMap();
  const manual = new Map();
  const lifetime = new AbortController();
  const {signal} = lifetime;
  let prefs, people, frame, healthTimer;
  let recentTopics = [];
  let feedbackProfile = null;
  let epoch = 0;
  const account = s => /^\/([A-Za-z0-9_]{1,15})\/?$/.exec(s || '')?.[1].toLowerCase();
  const currentUser = () => account(document.querySelector('[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href'));

  function owned(post, selector) {
    // Don't attribute a quoted post (usually a nested role=link) to the quoting author.
    return Array.from(post.querySelectorAll(selector)).filter(node => {
      if (node.closest(POST) !== post) return false;
      const quote = node.closest('div[role="link"],[data-testid="quoteTweet"]');
      return !quote || !post.contains(quote);
    });
  }

  // X's ad disclosure is separate from tweetText. Match a standalone header
  // marker, never a word in the caption, nickname, link, quoted post or card.
  const adLabel = value => !!value && value.length < 32 && /^(?:Ad|Promoted|Sponsored|广告|廣告|推广|推廣|赞助|贊助)$/i.test(
    value.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim()
  );
  const adMarker = '[data-testid="promotedIndicator"],[data-testid="adBadge"],[data-testid="promotedLabel"]';
  const notHeader = 'a, time, [hidden], [aria-hidden="true"], [role="link"], [role="group"], [data-qy-ui], ' +
    '[data-testid="tweetText"], [data-testid="quoteTweet"], [data-testid="card.wrapper"], ' +
    '[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="socialContext"]';
  function hasAdLabel(post, body) {
    const nodes = post.querySelectorAll('span, div, [aria-label], ' + adMarker);
    for (const node of nodes) {
      if (node === body) break;
      const label = (!node.childElementCount && adLabel(node.textContent)) || adLabel(node.getAttribute('aria-label'));
      if (!label && !(node.hasAttribute('data-testid') && node.matches(adMarker))) continue;
      if (node.closest(POST) !== post || node.closest(notHeader)) continue;
      if (body && !(node.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const name = node.closest('[data-testid="User-Name"]');
      if (name) {
        const handle = name.querySelector('a[href]');
        if (!handle || !(handle.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      }
      return true;
    }
    return false;
  }

  // Scope verification to the main author. Nicknames, emoji and badges in
  // repost headers or quotes must never count. Exclude explicit non-blue marks.
  function hasBlueBadge(user) {
    if (!user) return false;
    for (const badge of user.querySelectorAll('[data-testid="icon-verified"],svg[aria-label],[role="img"][aria-label]')) {
      if (badge.closest('[hidden],[aria-hidden="true"],[data-testid="quoteTweet"],[data-testid="socialContext"]')) continue;
      const label = badge.getAttribute('aria-label') || '';
      if (/gold|gray|grey|government|business|organi[sz]ation|金色|灰色|政府|企业|企業|组织|組織/i.test(label) ||
          badge.querySelector('linearGradient,radialGradient')) continue;
      if (badge.getAttribute('data-testid') === 'icon-verified' ||
          /^(?:(?:blue )?verified(?: account)?|已(?:认证|認證|验证|驗證)(?:账号|帳號|账户|帳戶)?)$/i.test(label.trim())) return true;
    }
    return false;
  }

  function readCopy(post) {
    const bodies = owned(post, '[data-testid="tweetText"]');
    // Keep the excerpt and source separate. Only the reference ID / alias
    // can group recommendations; quoted copy is not the author's text.
    const quote = post.querySelector(':scope :is([data-testid="quoteTweet"],div[role="link"]) [data-testid="tweetText"]') ||
      post.querySelector(':scope :is([data-testid="quoteTweet"],div[role="link"]) [lang|="en"]');
    const quoteText = quote && !bodies.includes(quote) ? quote.textContent.slice(0,1000) : '';
    const quoteCard = quote?.closest('div[role="link"],[data-testid="quoteTweet"]');
    const source = quoteCard?.querySelector('a[href*="/status/"] time')?.closest('a') ||
      quoteCard?.querySelector('a[href*="/status/"]');
    const quoted = /^\/(\w+)\/status\/(\d+)/.exec(source?.getAttribute('href') || '');
    const more = '[data-testid="tweet-text-show-more-link"],[data-testid="tweetTextShowMore"]';
    const links = new Set();
    const addLink = a => {
      const target = Feather.externalLink(a.getAttribute('href'),a.title,a.textContent.trim());
      if (target) links.add(target);
    };
    // X renders some emoji as images. Keep their alt text. Count URLs only
    // once even if both a shortened href and a visible domain are present.
    function visit(node) {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1 || node.matches(more + ',[hidden],[data-qy-ui]')) return '';
      if (node.tagName === 'IMG') return node.alt || '';
      if (node.tagName === 'BR') return '\n';
      if (node.matches('a[href]')) {
        addLink(node);
        if (/^(?:https?:\/\/|www\.|[\w.-]+\.[a-z]{2,}\b)/i.test(node.textContent.trim())) return ' ';
      }
      return Array.from(node.childNodes, visit).join('');
    }
    const marketingText = bodies.map(visit).join('\n');
    for (const card of owned(post,'[data-testid="card.wrapper"]')) {
      card.querySelectorAll('a[href]').forEach(addLink);
      const wrap = card.closest('a[href]');
      if (wrap && post.contains(wrap)) addLink(wrap);
    }
    return {
      text:bodies.map(node => node.textContent).join('\n'), anchor:bodies.at(-1),
      platformAd:prefs.marketing !== 'off' && hasAdLabel(post,bodies[0]),
      truncated:owned(post,more).length > 0, links:[...links], marketingText, quoteText,
      quoteId:quoted?.[2], quoteAuthor:quoted?.[1].toLowerCase()
    };
  }

  function read(post) {
    const timeLink = owned(post, 'a[href*="/status/"] time')[0]?.closest('a');
    const path = timeLink?.getAttribute('href') || '';
    const match = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/.exec(path);
    const user = owned(post, '[data-testid="User-Name"]')[0];
    const author = match?.[1].toLowerCase() || Array.from(user?.querySelectorAll('a[href]') || [])
      .map(a => account(a.getAttribute('href'))).find(Boolean);
    // X may split a nickname across several spans, followed by @handle and time.
    const header = user?.textContent || '';
    const separator = author ? header.toLowerCase().lastIndexOf('@' + author) : header.indexOf('@');
    const displayName = (separator < 0 ? header : header.slice(0,separator)).trim();
    const media = owned(post, 'video,[data-testid="videoPlayer"],[data-testid="videoComponent"]');
    const hints = [];
    if (media.length && prefs.voice !== 'off') {
      for (const el of media) {
        hints.push(el.getAttribute('aria-label'), el.getAttribute('title'));
        for (const track of el.textTracks || []) {
          hints.push(track.label);
          for (const cue of track.activeCues || []) hints.push(cue.text);
        }
      }
      for (const caption of owned(post, '[data-testid="videoCaption"],[data-testid="videoCaptions"]')) {
        hints.push(caption.textContent);
      }
    }
    const id = match?.[2];
    return {author, displayName, verified:prefs.marketing !== 'off' && hasBlueBadge(user),
      ...readCopy(post), video: !!media.length, clues: hints.filter(Boolean).join(' '), id};
  }

  // Keep this notice independent of extension APIs and the injected stylesheet:
  // either may be gone by the time an old X tab detects an update.
  function showNotice(message, refresh = false) {
    document.querySelector('[data-qy-ui="status"]')?.remove();
    const box = document.createElement('div');
    box.dataset.qyUi = 'status';
    box.setAttribute('role','status');
    box.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:12px;box-sizing:border-box;width:max-content;max-width:94vw;padding:12px 16px;border-radius:14px;color:white;background:#133532;box-shadow:0 4px 18px #0003;font:14px/1.5 system-ui,sans-serif';
    box.textContent = message;
    function action(label, fn) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'cursor:pointer;white-space:nowrap;color:#123631;background:#dcfaf3;padding:6px 10px;border:0;border-radius:8px;font:inherit';
      b.addEventListener('click',fn);
      box.append(b);
    }
    if (refresh) action('刷新本页', () => location.reload());
    action(refresh ? '稍后' : '关闭', () => box.remove());
    document.body?.append(box);
  }

  function active(error) {
    if (signal.aborted) return false;
    try {
      if (globalThis.chrome?.runtime?.id && !/extension context invalidated/i.test(error?.message ?? error)) return true;
    } catch { /* Chrome can invalidate the runtime getter itself. */ }
    lifetime.abort();
    observer.disconnect();
    clearInterval(healthTimer);
    if (frame != null) cancelAnimationFrame(frame);
    epoch++;
    dirty.clear();
    manual.clear();
    document.querySelectorAll(POST).forEach(removeUI);
    showNotice('有聊扫把已断开，请刷新此页。未生效的操作请刷新后重试。',true);
    return false;
  }

  function schedule(post) {
    if (signal.aborted || !post?.isConnected) return;
    dirty.add(post);
    if (frame == null && prefs) frame = requestAnimationFrame(flush);
  }
  function rescan() { document.querySelectorAll(POST).forEach(schedule); }

  function removeUI(post) {
    for (const node of post.querySelectorAll(UI)) if (node.closest(POST) === post) node.remove();
    post.removeAttribute('data-qy-fold');
  }
  const button = (label, title, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.textContent = label;
    b.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      if (!active()) return;
      try {
        await fn();
      } catch (error) {
        if (active(error)) showNotice('有聊扫把操作失败，请稍后重试。');
      }
    });
    return b;
  };

  async function authorAction(author, action) {
    const next = {...people};
    if (!action) delete next['@' + author];
    else next['@' + author] = action;
    await chrome.storage.local.set({people:next});
  }

  function prepareModel(post,state,visible) {
    if (!visible) { state.model = null; return; }
    if (state.model) return;
    const text = state.data.marketingText.trim();
    const count = Array.from(text.replace(/\s/gu,'')).length;
    const model = state.model = {count,status:'检测中'};
    if (count < 60) { model.status='字数不足'; return; }
    if (text.length > 32000) { model.status='超出长度'; return; }
    runModel(post,state,model,text);
  }

  async function runModel(post,state,model,text) {
    let result;
    try {
      result = await chrome.runtime.sendMessage({type:'localModel',text});
    } catch (error) {
      if (!active(error)) return;
    }
    // A recycled article, edited text or changed preference retires this job.
    if (!active() || !prefs.localModel || states.get(post) !== state || state.model !== model) return;
    if (Number.isFinite(result) && result >= 0 && result <= 100) {
      model.score = result;
      model.status = model.count < 250 ? '短文' : '';
    } else model.status = '不可用';
    schedule(post);
  }

  function scoreBadges(state, showStyle, showMarketing) {
    const box = document.createElement('div');
    box.dataset.qyUi = 'style';
    box.dir = 'ltr';
    // X sets its theme on the text rather than on the article.
    box.style.color = getComputedStyle(state.data.anchor).color;
    const detail = document.createElement('div');
    detail.hidden = true;
    const items = [];
    function sendFeedback(action) {
      if (!state.data.id || !state.fbKeys?.length) return;
      return chrome.runtime.sendMessage({
        type: 'feedback',
        post: String(Feather.hash(String(state.data.id))),
        action,
        keys: state.fbKeys
      });
    }
    function expand(key) {
      state.openRating = key;
      detail.hidden = !key;
      for (const item of items) {
        item.toggle.setAttribute('aria-expanded',String(item.key === key));
        if (item.key === key) {
          detail.replaceChildren(item.explanation);
          detail.dataset.level = item.level;
          if (prefs.learning && state.data.id && state.fbKeys?.length &&
              !state.marketing?.platformAd && (key === 'marketing' || key === 'template')) {
            const row = document.createElement('div');
            row.dataset.qyUi = 'feedback';
            const less = button('少看此类','本机记录同类特征，下次酌情加分（上限 ±20）',() => sendFeedback('less'));
            less.setAttribute('aria-pressed',String(state.fbAction === 'less'));
            const miss = button('误判','本机记录同类特征，下次酌情减分（上限 ±20）',() => sendFeedback('miss'));
            miss.setAttribute('aria-pressed',String(state.fbAction === 'miss'));
            row.append(less,miss);
            if (state.fbAction) row.append(button('撤销反馈','撤销对本条帖子的偏好反馈',() => sendFeedback('undo')));
            detail.append(row);
          }
        }
      }
    }
    function addBadge(key,caption,level,explanation) {
      const toggle = button(caption, caption + '，查看评分依据', () => {
        expand(state.openRating === key ? null : key);
      });
      toggle.dataset.rating = key;
      toggle.dataset.level = level;
      items.push({key,toggle,level,explanation});
      box.append(toggle);
    }
    const {rawLength, effectiveLength} = Feather.textStats(state.data.marketingText);
    const truncLabel = state.data.truncated ? '，预览截断' : '，未截断';
    function rating(key,name,result,threshold,empty,limit) {
      const {score,level,evidence} = result;
      const shownLevel = !score && state.data.truncated ? '预览未命中' : level;
      const total = evidence.reduce((sum,e) => sum + e.points,0);
      const points = evidence.map(e => e.label + ' +' + e.points).join('，') +
        (total > score ? '。合计 ' + total + ' 分，按 ' + score + ' 分封顶' : '');
      const isAdj = key === 'marketing' && prefs.learning && state.fb?.delta && !result.platformAd;
      const effective = isAdj ? Math.max(0, Math.min(100, score + state.fb.delta)) : score;
      const action = effective < threshold ? '未达阈值' :
        prefs[key] === 'hint' ? '达到阈值，仅提示' : '达到折叠阈值';
      const fbNote = isAdj
        ? '本地偏好调整 ' + (state.fb.delta > 0 ? '+' : '') + state.fb.delta + ' 分（基于已标记的同类特征，上限 ±20），综合 ' + effective + ' 分。'
        : '';
      const countsNote = '（有效 ' + effectiveLength + ' 字' + truncLabel + '）';
      const explanation = (points
        ? points + '。已读 ' + rawLength + ' 字' + countsNote
        : (rawLength ? '已读主文 ' + rawLength + ' 字，' + empty + countsNote : '没有读到可评分的主文')) +
        '。' + fbNote + action + '（' + threshold + ' 分）。' +
        (state.data.truncated ? '仅按已显示部分评分，展开原文后重算。' : '') + limit;
      const caption = name + ' · ' + shownLevel + '  ' + score + '/100';
      addBadge(key,caption,level,explanation);
    }
    if (showStyle) rating('template','AI 文风',state.style,prefs.threshold,
      '未匹配到常见套话、模板开场或重复对比','这是句式分，不是 AI 生成概率。');
    if (showMarketing) {
      const name = state.marketing.platformAd ? '营销程度 · X 广告' :
        state.marketing.storyBait ? '营销程度 · 悬念引流' : '营销程度';
      rating('marketing',name,state.marketing,prefs.marketingThreshold,
        '未匹配到推广线索',state.marketing.platformAd ? '依据页面广告标识，不影响 AI 文风分。' : '这是营销话术强度，不代表作者收取了广告费。');
    }
    if (state.model) {
      const {status,count,score} = state.model;
      const value = score == null ? status : (status ? status + ' ' : '') + score + '/100';
      const note = count < 60 ? '不足 60 字，不做推断。' : status === '不可用' ? '本地模型异常，请刷新页面重试。' :
        status === '超出长度' ? '正文过长，已跳过。' :
        (count < 250 ? '短文不稳定。' : '') + '分数越高越像模型训练中的 AI 文本，低分也不能证明是人写的。';
      addBadge('localModel','模型 · ' + value,'模型',
        'ProseGuard-ML · 已读主文 ' + count + ' 字。' + note +
        (state.data.truncated ? '仅按已显示部分，展开后重算。' : '') +
        '未针对中文推文校准，不是生成概率，不参与折叠。');
    }
    if (prefs.learning && state.fb?.delta && !state.marketing?.platformAd) {
      const fbNote = document.createElement('small');
      fbNote.textContent = '偏好 ' + (state.fb.delta > 0 ? '+' : '') + state.fb.delta;
      box.append(fbNote);
    }
    if (state.data.truncated) {
      const note = document.createElement('small');
      note.textContent = '仅已显示部分';
      box.append(note);
    }
    box.append(detail);
    expand(state.openRating);
    return box;
  }

  function render(post, state) {
    const {author, id, text} = state.data;
    const who = author && '@' + author;
    const status = people[who];
    const key = id || author + ':' + text;
    const reasons = [...state.flags];
    if (prefs.trends !== 'off' && state.trend?.trigger) {
      reasons.push({mode:prefs.trends,label:'同题跟推 · 48 小时内见 ' + state.topicCount + ' 个账号'});
    }
    if (state.match && prefs.copies !== 'off' && !reasons.some(r => r.key === 'copies')) {
      reasons.push({mode: prefs.copies, label: state.match === 100 ? '跨账号重复文案' : '跨账号近似文案'});
    }
    if (status === 'mute') reasons.splice(0, reasons.length, {mode:'fold',label:'已在本机屏蔽'});
    const fold = reasons.length > 0 && (manual.get(key) ?? reasons.some(x => x.mode === 'fold'));
    const cryptoFold = fold && reasons.some(r => r.key === 'crypto');
    const showStyle = state.style && (!cryptoFold || state.style.score > 0) && (prefs.showScores || state.style.score >= prefs.threshold);
    const showMarketing = state.marketing && state.data.anchor && (state.marketing.score || (!cryptoFold && /\p{Script=Han}/u.test(text))) &&
      (prefs.showScores || state.marketing.score >= prefs.marketingThreshold);
    prepareModel(post,state,prefs.localModel && status !== 'mute' && !cryptoFold && state.data.anchor &&
      (prefs.showScores || showStyle || showMarketing) && /\p{Script=Han}/u.test(state.data.marketingText));
    const showBadge = showStyle || showMarketing || !!state.model;
    const summary = reasons.filter(x => !(showStyle && x.key === 'template') && !(showMarketing && x.key === 'marketing'))
      .map(x => x.key === 'video' && state.hearing ? state.hearing : x.label).join('  /  ');
    const notice = reasons.length > 0;
    const signature = JSON.stringify([who, id, summary, notice, fold, prefs.quick, status,
      !!showStyle, prefs.template, prefs.threshold, !!showMarketing, prefs.marketing,
      prefs.marketingThreshold, prefs.learning, state.fb?.delta || 0, state.fbAction || '',
      state.fbKeys?.length || 0, state.data.truncated, state.model]);
    if (state.signature === signature && state.bar && post.contains(state.bar) &&
        (!showBadge || (post.contains(state.badge) && (fold || state.badge.previousSibling === state.data.anchor)))) return;
    removeUI(post);
    state.signature = signature;
    state.bar = null;
    state.badge = showBadge ? scoreBadges(state,showStyle,showMarketing) : null;
    if (state.badge && !fold) state.data.anchor.after(state.badge);
    const bar = document.createElement('div');
    bar.setAttribute('data-qy-ui', '');
    const mute = () => authorAction(author,'mute');
    const muteTitle = '本地屏蔽 ' + who + ' 的所有帖子，不在 X 拉黑';
    if (!notice) {
      if (!author || !prefs.quick) return;
      const row = owned(post,'[role="group"]').find(g => g.querySelector('[data-testid="reply"],[data-testid="like"],[data-testid="unlike"]'));
      if (!row) return;
      bar.dataset.qyUi = 'quick';
      bar.append(button('隐', muteTitle, mute));
      row.append(bar);
    } else {
      bar.dataset.qyUi = 'notice';
      const label = document.createElement('span');
      label.textContent = [who,summary].filter(Boolean).join(' · ') || '有聊扫把';
      bar.append(label);
      if (state.badge && fold) bar.append(state.badge);
      if (!fold && reasons.some(r => r.key === 'video') && !state.busy) {
        bar.append(button('测音调','只在本机分析正在播放的视频约 8 秒，不录音，不判定 AI',async () => {
          state.busy = true;
          state.hearing = '本机检查音调中…';
          schedule(post);
          state.hearing = await PitchCheck.check(owned(post,'video')[0],
            () => active() && states.get(post) === state && prefs.videoReview && prefs.voice !== 'off' &&
              !post.hasAttribute('data-qy-fold'));
          state.busy = false;
          schedule(post);
        }));
      }
      bar.append(button(fold ? '展开' : '折叠', fold ? '只展开这条' : '折叠这条', () => {
        if (manual.size >= 600) manual.delete(manual.keys().next().value);
        manual.set(key,!fold);
        schedule(post);
      }));
      if (author) {
        if (status === 'mute') {
          bar.append(button('撤销屏蔽', '取消本地屏蔽 ' + who, () => authorAction(author,null)));
        } else {
          bar.append(button('本地屏蔽', muteTitle, mute));
          bar.append(button('放行', '始终显示 ' + who + ' 的帖子', () => authorAction(author,'allow')));
        }
      }
      if (fold) {
        post.setAttribute('data-qy-fold','');
        post.querySelectorAll('video').forEach(v => { if (!v.paused) v.pause(); });
      }
      post.prepend(bar);
    }
    state.bar = bar;
  }

  function flush() {
    frame = null;
    if (!active()) return;
    const mine = currentUser();
    const pending = [], topics = [];
    const now = Date.now();
    const privatePage = /^\/(?:messages|i\/chat|compose|settings)(\/|$)/.test(location.pathname);
    for (const post of dirty) {
      if (!post.isConnected) continue;
      const data = prefs.enabled && !privatePage ? read(post) : null;
      const status = data && people['@' + data.author];
      if (!data || (mine && data.author === mine) || status === 'allow') {
        removeUI(post);
        states.delete(post);
        continue;
      }
      let state = states.get(post);
      if (!state || state.data.id !== data.id || state.data.author !== data.author || state.data.text !== data.text) {
        state = {data, match:0, checked:false};
        states.set(post,state);
      }
      const copyChanged = state.data.marketingText !== data.marketingText || state.data.quoteText !== data.quoteText;
      if (state.data.marketingText !== data.marketingText) state.model = null;
      if (copyChanged) {
        state.signals = null;
        state.style = null;
      }
      const linksChanged = state.data.links.join('\n') !== data.links.join('\n');
      if (copyChanged || linksChanged || state.data.quoteId !== data.quoteId) state.topic = undefined;
      if (copyChanged || state.data.truncated !== data.truncated || linksChanged ||
          state.data.platformAd !== data.platformAd || state.data.verified !== data.verified) {
        state.marketing = null;
        state.signature = null;
      }
      state.data = data;
      const activeStyle = status !== 'mute' && prefs.template !== 'off' && /\p{Script=Han}/u.test(data.text);
      const activeMarketing = status !== 'mute' && prefs.marketing !== 'off';
      const track = status !== 'mute' && prefs.trends !== 'off';
      if (activeStyle || activeMarketing || track) state.signals ??= Feather.openingSignals(data.marketingText,data.quoteText);
      // Preserve <br> and image-rendered emoji for paragraph and list detection.
      state.style = activeStyle ? (state.style || Feather.templateScore(data.marketingText,state.signals,data.quoteText)) : null;
      state.marketing = activeMarketing ?
        (state.marketing || Feather.marketingScore(data.marketingText,data.links,data.truncated,state.signals,data)) : null;
      if (track && state.topic === undefined) {
        state.topic = Feather.trendSample(data,state.signals,state.marketing);
        if (state.topic) topics.push(state.topic);
      }
      state.trend = track && state.topic ? Feather.trendEvaluate(recentTopics,state.topic,now) : null;
      state.topicCount = state.trend?.trigger ? state.trend.promoCount : 0;
      state.flags = status === 'mute' ? [] : Feather.assess(data,prefs,state.style,state.marketing);
      if (prefs.learning && status !== 'mute' && state.marketing && !state.marketing.platformAd) {
        state.fbKeys = Feather.feedbackFeatures(data,state.style,state.marketing);
        state.fb = Feather.feedbackAdjust(state.fbKeys,feedbackProfile);
        const postHash = data.id ? String(Feather.hash(String(data.id))) : '';
        state.fbAction = postHash ? (feedbackProfile?.recent?.find(r => r.post === postHash)?.action || null) : null;
        if (state.fb.delta && prefs.marketing && prefs.marketing !== 'off') {
          const effective = Math.max(0, Math.min(100, state.marketing.score + state.fb.delta));
          const idx = state.flags.findIndex(f => f.key === 'marketing');
          if (idx >= 0) state.flags.splice(idx, 1);
          if (effective >= prefs.marketingThreshold) {
            state.flags.unshift({
              key: 'marketing',
              mode: prefs.marketing,
              label: '营销程度 ' + state.marketing.score + '/100（偏好 ' + (state.fb.delta > 0 ? '+' : '') + state.fb.delta + '）'
            });
          }
        }
      } else {
        state.fbKeys = [];
        state.fb = {delta: 0, matched: 0};
        state.fbAction = null;
      }
      if (!state.checked && status !== 'mute' && prefs.copies !== 'off') {
        const fp = Feather.fingerprint(data.text,data.author,data.id);
        state.checked = true;
        if (fp) pending.push({post,state,fp});
      }
      render(post,state);
    }
    dirty.clear();
    if (pending.length) compare(pending,epoch);
    if (topics.length) recordTopics(topics);
  }

  async function recordTopics(items) {
    try {
      await chrome.runtime.sendMessage({type:'trends',items});
    } catch (error) {
      active(error); // Offline history must not disable single-post scoring.
    }
  }

  async function compare(pending,version) {
    let scores;
    try {
      scores = await chrome.runtime.sendMessage({type:'match',items:pending.map(p=>p.fp)});
    } catch (error) {
      active(error); // A temporary worker outage alone should not stop local filtering.
      return;
    }
    if (!active() || !scores || epoch !== version) return;
    pending.forEach(({post,state},i) => {
      if (states.get(post) === state && scores[i]) {
        state.match = scores[i];
        schedule(post);
      }
    });
  }

  const tracks = new WeakSet();
  function watchVideo(video) {
    if (tracks.has(video)) return;
    tracks.add(video);
    const post = () => video.closest(POST);
    const cues = () => schedule(post());
    const watch = track => track?.addEventListener?.('cuechange',cues,{signal});
    for (const track of video.textTracks || []) watch(track);
    video.textTracks?.addEventListener?.('addtrack', e => { watch(e.track); cues(); },{signal});
    video.addEventListener('play', () => {
      if (active() && post()?.hasAttribute('data-qy-fold')) video.pause();
    },{signal});
  }

  function added(node) {
    if (node.nodeType !== 1) return;
    if (node.matches(POST)) schedule(node);
    node.querySelectorAll(POST).forEach(schedule);
    if (node.matches('video')) watchVideo(node);
    node.querySelectorAll('video').forEach(watchVideo);
    if (node.matches('[data-testid="AppTabBar_Profile_Link"]')) rescan();
  }

  const observer = new MutationObserver(records => {
    for (const r of records) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!el || el.closest(UI)) continue;
      if (['aria-label','title'].includes(r.attributeName) && !el.matches('a[href]') &&
          !el.closest('[data-testid="User-Name"]') &&
          !(r.attributeName === 'aria-label' && (adLabel(r.oldValue) || adLabel(el.getAttribute('aria-label')))) &&
          !el.matches('video,[data-testid="videoPlayer"],[data-testid="videoComponent"]')) continue;
      if (r.type === 'childList') {
        if ([...r.addedNodes, ...r.removedNodes].every(n => n.nodeType === 1 && n.matches(UI))) continue;
        r.addedNodes.forEach(added);
      }
      if (r.type === 'attributes' && el.matches('[data-testid="AppTabBar_Profile_Link"]')) rescan();
      if (r.type === 'attributes' && el.hasAttribute('data-qy-fold') && !el.matches(POST)) {
        removeUI(el);
        states.delete(el);
      }
      const post = el.closest(POST);
      if (!post || el.closest('[role="group"]') && r.type === 'characterData') continue;
      schedule(post);
    }
  });

  async function start() {
    if (!active()) return;
    // Capture the version on injection, not when a newer popup queries this tab.
    const version = chrome.runtime.getManifest().version;
    const saved = await chrome.storage.local.get(['prefs','people','recentTopics','feedbackProfile']);
    if (!active()) return;
    prefs = {...Feather.defaults, ...saved.prefs};
    people = saved.people || {};
    recentTopics = saved.recentTopics || [];
    feedbackProfile = saved.feedbackProfile || null;
    chrome.runtime.onMessage.addListener((request,sender,reply) => {
      if (!active() || request.type !== 'feedStatus' || sender.id !== chrome.runtime.id) return;
      const posts = [...document.querySelectorAll(POST)];
      reply({
        version,
        total:posts.length,
        scored:posts.filter(post => {
          const state = states.get(post);
          return state?.style || Number.isFinite(state?.model?.score) ||
            (state?.marketing && (state.marketing.score || /\p{Script=Han}/u.test(state.data.text)));
        }).length,
        folded:posts.filter(post => post.hasAttribute('data-qy-fold')).length
      });
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !('prefs' in changes || 'people' in changes || 'cleared' in changes || 'recentTopics' in changes || 'feedbackProfile' in changes || 'feedbackReset' in changes) || !active()) return;
      if (changes.feedbackProfile || changes.feedbackReset) {
        feedbackProfile = changes.feedbackReset ? null : (changes.feedbackProfile.newValue || null);
        if (!changes.prefs && !changes.people && !changes.cleared && !changes.recentTopics) {
          if (prefs.learning) rescan();
          return;
        }
      }
      if (changes.recentTopics) {
        recentTopics = changes.recentTopics.newValue || [];
        if (prefs.trends !== 'off') {
          for (const post of document.querySelectorAll(POST)) {
            if (states.get(post)?.topic) schedule(post);
          }
        }
        if (!changes.prefs && !changes.people && !changes.cleared) return;
      }
      if (changes.prefs) prefs = {...Feather.defaults, ...changes.prefs.newValue};
      if (changes.people) people = changes.people.newValue || {};
      if (changes.cleared) {
        epoch++;
        recentTopics = [];
        for (const post of document.querySelectorAll(POST)) {
          const state = states.get(post);
          if (state) {
            state.match = 0;
            state.topicCount = 0;
            state.trend = null;
          }
        }
      }
      manual.clear();
      rescan();
    });
    observer.observe(document.body, {subtree:true, childList:true, characterData:true,
      attributes:true, attributeOldValue:true, attributeFilter:['href','data-testid','src','aria-label','aria-hidden','hidden','title','alt']});
    added(document.body);
    window.addEventListener('popstate', rescan, {signal});
  }

  // Check the local runtime only; no network requests or worker wakeups.
  function checkTab() {
    if (!document.hidden) active();
  }
  window.addEventListener('pageshow',checkTab,{signal});
  window.addEventListener('focus',checkTab,{signal});
  document.addEventListener('visibilitychange',checkTab,{signal});
  healthTimer = setInterval(checkTab, 10000);
  start().catch(error => {
    if (active(error)) showNotice('有聊扫把启动失败，请刷新此页重试。',true);
  });
})();
