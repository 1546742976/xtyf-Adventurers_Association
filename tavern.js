const login = document.querySelector('#login');
const hall = document.querySelector('#hall');
const form = document.querySelector('#signin');
const account = document.querySelector('#account');
const password = document.querySelector('#password');
const error = document.querySelector('#error');
const sessionKey = 'xtyf.tavern.demo';
const theme = document.querySelector('#theme');
const musicButton = document.querySelector('#music');
const musicKey = sessionKey + '.music';
let musicEnabled = true;
theme.volume = 0.45;
const progressKey = sessionKey + '.quests';
const questMarks = Object.freeze({ vision: '视', mechanics: '机', control: '控', publicity: '宣', hardware: '硬' });
const offline = location.protocol === 'file:';
let currentRole = 'member';
let quests = [
  { id: 'hearth', mark: questMarks.control, name: '给壁炉添柴', detail: '从后院搬来一捆干柴，堆在炉边。', coins: 5 },
  { id: 'cellar', mark: questMarks.vision, name: '清点地窖酒桶', detail: '数清地窖里的麦酒桶，记在账簿上。', coins: 8 },
  { id: 'letter', mark: questMarks.publicity, name: '送信到驿站', detail: '把盖着协会火漆的信送到北门驿站。', coins: 12 },
];
const board = document.querySelector('#board');
let boardLift = null;
const entries = document.querySelector('#entries');
const boardTitle = document.querySelector('#board-title');
const speech = document.querySelector('#speech');
const conversation = document.querySelector('.conversation');
const take = document.querySelector('#take');
const turnIn = document.querySelector('#turn-in');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const greeting = '冒险家，今天是来领份差事，还是来交差？';
const finished = '今天的差事都办妥了。';
let progress = {};
let signedIn = false;

// Some browsers disable storage for locally opened files.
try {
  musicEnabled = sessionStorage.getItem(musicKey) !== 'off';
  signedIn = offline && sessionStorage.getItem(sessionKey) === 'guest';
  if (signedIn) progress = JSON.parse(sessionStorage.getItem(progressKey)) || {};
} catch {}

function updateMusicButton() {
  musicButton.setAttribute('aria-pressed', String(!theme.paused));
  musicButton.title = theme.paused ? '播放《炉边小调》' : '暂停《炉边小调》';
}

function playTheme() {
  // After a refresh the browser can require a click before playing again.
  theme.play().catch(updateMusicButton);
}

theme.addEventListener('play', updateMusicButton);
theme.addEventListener('pause', updateMusicButton);
musicButton.addEventListener('click', () => {
  musicEnabled = theme.paused;
  if (musicEnabled) playTheme();
  else theme.pause();
  try { sessionStorage.setItem(musicKey, musicEnabled ? 'on' : 'off'); } catch {}
});

function allDone() {
  return quests.length > 0 && quests.every(quest => progress[quest.id] === 'done');
}

function saveProgress() {
  try {
    if (signedIn) sessionStorage.setItem(progressKey, JSON.stringify(progress));
    else sessionStorage.removeItem(progressKey);
  } catch {}
}

async function animate(element, frames, options) {
  if (reduceMotion.matches) return;
  const animation = element.animate(frames, options);
  await animation.finished;
}

async function arrive() {
  login.inert = true;
  await animate(login.querySelector('.register'), [{ opacity: 1 }, { opacity: 0 }], 150);
  setSession(true);
  showPage();
  login.inert = false;
  hall.inert = true;
  await Promise.all([
    animate(hall.querySelector('.wide-shot'), [{ transform: 'scale(1)' }, { transform: 'scale(1.65)' }], 1050),
    animate(hall.querySelector('.close-shot'), [{ opacity: 0 }, { opacity: 0, offset: .28 }, { opacity: 1 }], 1050),
    animate(conversation, [{ opacity: 0 }, { opacity: 0, offset: .66 }, { opacity: 1 }], 1050),
  ]);
  hall.inert = false;
  document.querySelector('#hall-title').focus({ preventScroll: true });
}

function deliveryForm(quest) {
  entries.innerHTML = '<form class="delivery"><h3></h3><label>完成图片（JPG、PNG 或 WebP，最多 5 MB）<input name="picture" type="file" accept="image/jpeg,image/png,image/webp" required></label><label>完成备注<textarea name="note" maxlength="1000" rows="3" required placeholder="说明你完成了什么"></textarea></label><p role="alert"></p><button type="submit">提交交付</button></form>';
  const delivery = entries.firstElementChild;
  delivery.querySelector('h3').textContent = quest.name;
  const picture = delivery.elements.picture;
  const note = delivery.elements.note;
  const message = delivery.querySelector('[role=alert]');
  picture.focus();
  delivery.addEventListener('submit', async event => {
    event.preventDefault();
    if (delivery.inert) return;
    const file = picture.files[0];
    if (!note.value.trim()) { message.textContent = '请填写完成备注'; note.focus(); return; }
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      message.textContent = '请选择 5 MB 以内的 JPG、PNG 或 WebP 图片';
      return;
    }
    delivery.inert = true;
    message.textContent = '正在提交…';
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('读取图片失败，请重新选择'));
        reader.readAsDataURL(file);
      });
      const receipt = { id: quest.id, action: 'deliver', note: note.value.trim(), image: dataUrl.split(',')[1] };
      if (offline) {
        const preview = new Image();
        preview.src = dataUrl;
        await preview.decode();
      } else {
        await guildRequest('action', receipt);
      }
      progress[quest.id] = 'done';
      if (offline) saveProgress();
      speech.textContent = `${offline ? '演示交付完成。' : '交付材料已保存。'}干得好，这是你的报酬：${quest.coins} 枚铜币。${allDone() ? finished : ''}`;
    } catch (problem) {
      message.textContent = problem.message || '提交失败，请重试';
      delivery.inert = false;
      return;
    }
    delivery.inert = false;
    await closeBoard();
  });
}

const contract = document.querySelector('#contract');
const sign = document.querySelector('#sign');
const back = document.querySelector('#scroll-back');
const contractStatus = document.querySelector('#contract-status');
let inspectedQuest;

function inspectContract(quest) {
  inspectedQuest = quest;
  contract.classList.remove('sealed');
  document.querySelector('#scroll-kind').textContent = '协会委托书';
  document.querySelector('#contract-title').textContent = quest.name;
  document.querySelector('#contract-detail').textContent = quest.detail;
  document.querySelector('#contract-reward').textContent = `委托报酬 · ${quest.coins} 铜币`;
  contract.querySelector('.wax').hidden = true;
  contractStatus.textContent = currentRole === 'reader' ? '只读账号可查阅委托。' : '';
  back.disabled = false;
  sign.disabled = false;
  sign.hidden = currentRole === 'reader';
  contract.showModal();
  document.querySelector('#contract-title').focus({preventScroll:true});
  contract.querySelector('.scroll-writing').scrollTop = 0;
}

back.addEventListener('click', () => contract.close());
contract.addEventListener('cancel', event => { if (back.disabled) event.preventDefault(); });
sign.addEventListener('click', async () => {
  if (sign.disabled || currentRole === 'reader') return;
  const quest = inspectedQuest;
  sign.disabled = back.disabled = true;
  try {
    if (!offline) await guildRequest('action', { id: quest.id, action: 'take' });
  } catch (problem) {
    back.disabled = false;
    sign.disabled = [401,403,409].includes(problem.status);
    contractStatus.textContent = problem.message;
    return;
  }
  progress[quest.id] = 'taken';
  if (offline) saveProgress();
  document.querySelector('#scroll-kind').textContent = '协会委托契约';
  contractStatus.textContent = '契约已签订，委托已领取。';
  sign.hidden = true;
  contract.querySelector('.wax').hidden = false;
  contract.classList.add('sealed');
  await new Promise(resolve => setTimeout(resolve, 3000));
  await animate(contract.querySelector('.scroll-sheet'), [
    {transform:'scaleY(1)'}, {transform:'scaleY(.1)', offset:.55},
    {transform:'translateY(-12px) scaleY(.12)', offset:.7},
    {transform:'translate(26vw,-30vh) rotate(12deg) scale(.45,.08)', opacity:0}
  ], {duration:520,easing:'ease-in',fill:'forwards'});
  contract.close();
  contract.querySelector('.scroll-sheet').getAnimations().forEach(effect => effect.cancel());
  speech.textContent = `「${quest.name}」就交给你了。办完来找我交差。`;
  await closeBoard();
});

async function openBoard(delivering) {
  if (!offline) {
    try {
      const result = await guildRequest('quests');
      if (!signedIn) return;
      currentRole = result.role;
      document.querySelector('#manage').hidden = currentRole !== 'admin';
      quests = result.quests;
      progress = Object.fromEntries(quests.map(q => [q.id, q.status]));
    } catch (problem) {
      reportProblem(problem);
      return;
    }
  }
  boardTitle.textContent = delivering ? '交付任务' : '领取任务';
  entries.replaceChildren();
  const available = quests.filter(quest => delivering ? progress[quest.id] === 'taken' : !progress[quest.id]);
  for (const quest of available) {
    if (!delivering) {
      const plank = document.createElement('button');
      plank.type = 'button';
      plank.className = 'quest title-plank';
      plank.setAttribute('aria-haspopup', 'dialog');
      const mark = document.createElement('span');
      mark.className = 'illuminated';
      mark.textContent = quest.mark;
      plank.append(mark, document.createTextNode(quest.name));
      plank.addEventListener('click', () => inspectContract(quest));
      entries.append(plank);
      continue;
    }
    const row = document.createElement('article');
    row.className = 'quest';
    row.innerHTML = '<div><h3><span class="illuminated"></span></h3><p></p><span class="reward"></span></div><button type="button"></button>';
    row.querySelector('.illuminated').textContent = quest.mark;
    row.querySelector('h3').append(' ' + quest.name);
    row.querySelector('p').textContent = quest.detail;
    row.querySelector('.reward').textContent = `报酬 · ${quest.coins} 铜币`;
    const action = row.querySelector('button');
    action.textContent = currentRole === 'reader' ? '只读' : '填写交付材料';
    action.disabled = currentRole === 'reader';
    action.addEventListener('click', () => deliveryForm(quest));
    entries.append(row);
  }
  if (!available.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    const message = document.createElement('p');
    message.textContent = !quests.length ? '暂无委托，等待管理员发布。' : allDone() ? finished : delivering ? '你还没接差事。' : '委托都接下了，办完就来交差吧。';
    empty.append(message);
    if (quests.length && !allDone()) {
      const swap = document.createElement('button');
      swap.type = 'button';
      swap.textContent = delivering ? '去领取' : '去交付';
      swap.addEventListener('click', () => openBoard(!delivering));
      empty.append(swap);
    }
    entries.append(empty);
  }
  if (!board.open) {
    board.showModal();
    hall.classList.add('board-raised');
    if (!reduceMotion.matches) {
      boardLift = board.animate(
        [{ transform: 'translateY(calc(100% + var(--board-bottom)))' }, { transform: 'translateY(0)' }],
        { duration: 400, easing: 'cubic-bezier(.22,.68,.24,1)' }
      );
    }
  }
  boardTitle.focus({ preventScroll: true });
}

async function closeBoard() {
  if (!board.open || board.inert || entries.querySelector('.delivery[inert]')) return;
  board.inert = true;
  hall.classList.remove('board-raised');
  if (boardLift) {
    if (!reduceMotion.matches) {
      boardLift.reverse();
      await boardLift.finished;
    }
    boardLift.cancel();
    boardLift = null;
  }
  board.close();
  board.inert = false;
}

take.addEventListener('click', () => openBoard(false));
turnIn.addEventListener('click', () => openBoard(true));
document.querySelector('#lower').addEventListener('click', closeBoard);
board.addEventListener('cancel', event => {
  event.preventDefault();
  closeBoard();
});

function setSession(active) {
  signedIn = active;
  if (!offline) return;
  try {
    if (active) sessionStorage.setItem(sessionKey, 'guest');
    else sessionStorage.removeItem(sessionKey);
  } catch {}
}

function showPage(moveFocus = false) {
  const route = signedIn ? '#/home' : '#/login';
  if (location.hash !== route) location.replace(route);
  login.hidden = signedIn;
  hall.hidden = !signedIn;
  document.querySelector('#rewards').hidden = offline;
  document.querySelector('#profile-link').hidden = offline;
  document.querySelector('#manage').hidden = offline || currentRole !== 'admin';
  document.querySelector('#online').hidden = !offline;
  document.title = (signedIn ? '酒馆吧台' : '登录') + ' · 巡天御风冒险家协会';
  if (moveFocus) (signedIn ? document.querySelector('#hall-title') : account).focus();
}

form.addEventListener('input', () => {
  error.textContent = '';
  password.removeAttribute('aria-describedby');
});

function reportProblem(problem) {
  if (problem.status === 401) {
    setSession(false);
    theme.pause();
    showPage(true);
  }
  (signedIn ? speech : error).textContent = problem.message;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (login.inert || signedIn) return;
  if (!offline) {
    form.inert = true;
    try { currentRole = (await guildRequest('login', { name: account.value, password: password.value })).role; }
    catch (problem) { error.textContent = problem.message; return; }
    finally { form.inert = false; }
  } else if (account.value.trim() !== 'guest' || password.value !== 'tavern') {
    error.textContent = '账号或密码有误，请重新输入。';
    password.setAttribute('aria-describedby', 'error');
    password.focus();
    password.select();
    return;
  }
  form.reset();
  error.textContent = '';
  speech.textContent = greeting;
  if (musicEnabled) playTheme();
  arrive();
});

document.querySelector('#logout').addEventListener('click', async () => {
  if (!offline) {
    try { await guildRequest('logout', {}); }
    catch (problem) { reportProblem(problem); return; }
  }
  theme.pause();
  theme.currentTime = 0;
  setSession(false);
  progress = {};
  if (offline) saveProgress();
  showPage(true);
});
window.addEventListener('hashchange', () => showPage());
speech.textContent = allDone() ? finished : greeting;
async function initializeHall() {
  if (!offline) {
    document.querySelector('#login-hint').textContent = '使用管理员分配的协会账号登录';
    try { currentRole = (await guildRequest('me')).role; signedIn = true; }
    catch (problem) { if (problem.status !== 401) error.textContent = problem.message; }
  }
  showPage();
  if (signedIn && musicEnabled) playTheme();
}
initializeHall();
