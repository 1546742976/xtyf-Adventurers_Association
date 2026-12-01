const notice = document.querySelector('#notice');
const panel = document.querySelector('#administration');
const preview = document.querySelector('#material-preview');
const imageArea = document.querySelector('#material-image');
let previewRequest = 0;
preview.querySelector('button').addEventListener('click', () => preview.close());
preview.addEventListener('close', () => {
  previewRequest++;
  imageArea.replaceChildren();
});
const roles = { admin: '管理员', member: '成员', reader: '只读' };

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function failed(problem) {
  notice.textContent = problem.message;
  if (problem.status === 401 || problem.status === 403) panel.hidden = true;
}

async function previewMaterial(row, title, owner) {
  const request = ++previewRequest;
  const status = document.querySelector('#material-status');
  document.querySelector('#material-title').textContent = title;
  document.querySelector('#material-owner').textContent = owner;
  document.querySelector('#material-note').textContent = row.note;
  imageArea.replaceChildren();
  status.textContent = '正在加载图片…';
  preview.showModal();
  try {
    const result = await guildRequest('submission/' + row.submission);
    const image = new Image();
    image.alt = `${row.name}交付「${title}」的图片`;
    image.src = result.image;
    await image.decode();
    if (request !== previewRequest || !preview.open) return;
    imageArea.append(image);
    status.textContent = '';
  } catch (problem) {
    if (request !== previewRequest || !preview.open) return;
    if (problem.status === 401 || problem.status === 403) {
      preview.close();
      failed(problem);
    } else status.textContent = '图片加载失败，请关闭后重新预览。';
  }
}

function renderDeliveries(state) {
  const list = document.querySelector('#deliveries');
  list.replaceChildren();
  const titles = new Map(state.quests.map(q => [q.id, q.name]));
  const deliveries = state.progress.filter(row => row.status === 'done');
  if (!deliveries.length) list.append(element('p', '还没有已交付的任务。'));
  for (const row of deliveries) {
    const card = document.createElement('article');
    const title = titles.get(row.quest);
    const owner = `${row.name} · ${new Date(row.updated * 1000).toLocaleString('zh-CN')}`;
    card.append(element('h3', title), element('p', owner));
    if (row.submission) {
      const open = element('button', '预览交付图片');
      open.setAttribute('aria-haspopup', 'dialog');
      open.addEventListener('click', () => previewMaterial(row, title, owner));
      card.append(element('p', '完成备注：' + row.note), open);
    } else card.append(element('p', '历史交付，无附件记录'));
    list.append(card);
  }
}

async function refresh() {
  const state = await guildRequest('admin');
  panel.hidden = false;
  renderDeliveries(state);
  const records = document.querySelector('#records');
  records.replaceChildren();
  if (!state.quests.length) records.append(element('p', '尚未发布任务。'));
  for (const quest of state.quests) {
    const rows = state.progress.filter(row => row.quest === quest.id);
    const done = rows.filter(row => row.status === 'done').length;
    records.append(element('h3', quest.name), element('p', `进行中 ${rows.length - done} 人 · 已完成 ${done} 人`));
    for (const row of rows) {
      records.append(element('p', `${row.name} · ${row.status === 'done' ? '已交付' : '已领取'} · ${new Date(row.updated * 1000).toLocaleString('zh-CN')}`));
    }
  }
  const users = document.querySelector('#users');
  users.replaceChildren();
  for (const user of state.users) {
    const row = document.createElement('form');
    const label = element('label', user.name);
    const select = document.createElement('select');
    for (const [value, title] of Object.entries(roles)) select.add(new Option(title, value));
    select.value = user.role;
    label.append(select);
    row.append(label, element('button', '保存权限'));
    bind(row, 'role', () => ({ name: user.name, role: select.value }), '权限已更新');
    users.append(row);
  }
}

function bind(form, path, values, success) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.inert) return;
    form.inert = true;
    try {
      await guildRequest(path, values());
      form.reset();
      notice.textContent = success;
      await refresh();
    } catch (problem) { failed(problem); }
    finally { form.inert = false; }
  });
}

const publish = document.querySelector('#publish');
bind(publish, 'publish', () => {
  const data = Object.fromEntries(new FormData(publish));
  return { ...data, coins: Number(data.coins) };
}, '任务已发布');
const create = document.querySelector('#create');
bind(create, 'create-user', () => Object.fromEntries(new FormData(create)), '账号已创建');
document.querySelector('#refresh').addEventListener('click', () => refresh().catch(failed));
refresh().catch(failed);
