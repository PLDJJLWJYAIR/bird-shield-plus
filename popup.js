'use strict';
const $ = id => document.getElementById(id);
let db, prefs, people, statusTimer, version;
const rules = [
  ['template','AI 文风评分','套话密度、排比与英文引用重写'],
  ['marketing','营销程度','蓝标长文、变现教程、引流与广告'],
  ['trends','热点跟推','48 小时内多个账号推广同一主题'],
  ['crypto','币圈账号与内容','昵称、@账号、交易所与行情词'],
  ['copies','重复与搬运','转载标记、近 7 天跨账号相似文案'],
  ['voice','疑似 AI 配音','看文案、标签和可读字幕，不听录音']
];

for (const [key,title,tip] of rules) {
  const el = document.createElement('div');
  el.className = 'item';
  const label = document.createElement('label');
  label.htmlFor = key;
  label.textContent = title;
  const sub = document.createElement('p');
  sub.textContent = tip;
  label.append(sub);
  const select = document.createElement('select');
  select.id = key;
  select.add(new Option('折叠','fold'));
  select.add(new Option('提示','hint'));
  select.add(new Option('关闭','off'));
  el.append(label,select);
  $('rules').append(el);
  if (key === 'template' || key === 'marketing') {
    const setting = key === 'template' ? 'threshold' : 'marketingThreshold';
    const box = document.createElement('label');
    box.className = 'slider';
    box.htmlFor = setting;
    box.textContent = '触发分数 ';
    const value = document.createElement('output');
    const range = document.createElement('input');
    Object.assign(range, {id:setting, type:'range', min:50, max:95, step:5});
    range.oninput = () => { value.value = range.value; };
    box.append(value,range);
    el.append(box);
  }
}

function updatePrefs(settings) {
  prefs = {...Feather.defaults,...settings};
  for (const [k,v] of Object.entries(prefs)) {
    if (!$(k)) continue;
    if (typeof v === 'boolean') $(k).checked = v;
    else $(k).value = v;
  }
  $('state').textContent = prefs.enabled ? '正在检查当前页面…' : '已暂停过滤';
  for (const [key,setting] of [['template','threshold'],['marketing','marketingThreshold']]) {
    const box = $(setting).parentElement;
    box.hidden = prefs[key] === 'off';
    box.querySelector('output').value = prefs[setting];
  }
  $('showScores').disabled = prefs.template === 'off' && prefs.marketing === 'off' && !prefs.localModel;
  $('videoReview').disabled = prefs.voice === 'off';
  syncStatus();
}
let update = 0;
function disconnected(error) {
  if (!/extension context invalidated/i.test(error?.message ?? error)) return false;
  clearInterval(statusTimer);
  update++;
  $('state').textContent = '有聊扫把已断开 · 请重新打开插件';
  $('note').textContent = '更新后请刷新已打开的 X 页面。';
  document.querySelectorAll('button, input, select').forEach(el => { el.disabled = true; });
  return true;
}
async function syncStatus() {
  const id = ++update;
  if (!prefs.enabled) return;
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const stats = await chrome.tabs.sendMessage(tab.id,{type:'feedStatus'});
    if (id !== update) return;
    if (!stats) {
      $('state').textContent = '页面未响应 · 请刷新 X';
      return;
    }
    if (stats.version !== version) {
      $('state').textContent = (stats.version ? '页面脚本 v' + stats.version : '页面脚本版本未知') + ' · 请刷新 X';
      return;
    }
    $('state').textContent = stats.total
      ? '已连接 · 本页 ' + stats.total + ' · 已评分 ' + stats.scored + ' · 折叠 ' + stats.folded
      : '已连接 X · 等待帖子加载';
  } catch (error) {
    if (id === update && !disconnected(error)) $('state').textContent = '未连接 · 请打开 X，更新后请刷新页面';
  }
}
function refreshList(entries) {
  people = entries || {};
  const keys = Object.keys(people).sort();
  $('manage').textContent = '屏蔽与放行 · ' + keys.length;
  $('people').replaceChildren();
  if (!keys.length) $('people').textContent = '还没有设置例外账号。';
  for (const who of keys) {
    const row = document.createElement('div');
    row.className = 'person';
    row.textContent = who + (people[who] === 'mute' ? ' · 已屏蔽' : ' · 已放行');
    const remove = document.createElement('button');
    remove.textContent = '撤销';
    remove.onclick = async () => {
      const copy = {...people};
      delete copy[who];
      try {
        await db.set({people:copy});
      } catch (error) {
        if (!disconnected(error)) $('note').textContent = '撤销失败，请重试。';
      }
    };
    row.append(remove);
    $('people').append(row);
  }
}

async function start() {
  version = chrome.runtime.getManifest().version;
  $('version').textContent = 'v' + version;
  db = chrome.storage.local;
  const stored = await db.get(['prefs','people']);
  updatePrefs(stored.prefs);
  // Only runs for the lifetime of the popup. No timeline content leaves the tab.
  statusTimer = setInterval(syncStatus, 1800);
  refreshList(stored.people);
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local') return;
    if (changes.people) refreshList(changes.people.newValue);
    if (changes.prefs) updatePrefs(changes.prefs.newValue);
  });

  document.addEventListener('change', async e => {
    const el = e.target;
    if (!Object.hasOwn(Feather.defaults,el.id)) return;
    prefs[el.id] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? el.valueAsNumber : el.value;
    try {
      await db.set({prefs});
      $('note').textContent = '设置已保存';
    } catch (error) {
      if (!disconnected(error)) $('note').textContent = '保存失败，请重新打开扩展。';
    }
  });
  $('clear').onclick = async () => {
    if (!confirm('清空本机的去重与热点记录？不会清除屏蔽或放行的作者。')) return;
    let ok;
    try {
      ok = await chrome.runtime.sendMessage({type:'clear'});
    } catch (error) {
      if (disconnected(error)) return;
    }
    $('note').textContent = ok ? '去重与热点记录已清除' : '清除失败，请重新打开扩展。';
  };
  $('resetLearning').onclick = async () => {
    if (!confirm('重置本机偏好学习记录？不会清除屏蔽或放行的作者。')) return;
    let ok;
    try {
      ok = await chrome.runtime.sendMessage({type:'resetFeedback'});
    } catch (error) {
      if (disconnected(error)) return;
    }
    $('note').textContent = ok ? '本地偏好记录已重置' : '重置失败，请重新打开扩展。';
  };
}
start().catch(error => {
  if (!disconnected(error)) $('note').textContent = '请从 Chrome 扩展栏打开有聊扫把。';
});
