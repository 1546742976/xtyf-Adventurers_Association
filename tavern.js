function mountHall(page, signal) {
  const login = page.querySelector('#login');
  const hall = page.querySelector('#hall');
  const form = page.querySelector('#signin');
  const account = page.querySelector('#account');
  const password = page.querySelector('#password');
  const error = page.querySelector('#error');
  const sessionKey = 'xtyf.tavern.demo';
  const progressKey = sessionKey + '.quests';
  const questMarks = Object.freeze({ vision: '视', mechanics: '机', control: '控', publicity: '宣', hardware: '硬' });
  const offline = location.protocol === 'file:';
  let currentRole = 'member';
  let quests = [
    { id: 'hearth', mark: questMarks.control, name: '给壁炉添柴', detail: '从后院搬来一捆干柴，堆在炉边。', coins: 5 },
    { id: 'cellar', mark: questMarks.vision, name: '清点地窖酒桶', detail: '数清地窖里的麦酒桶，记在账簿上。', coins: 8 },
    { id: 'letter', mark: questMarks.publicity, name: '送信到驿站', detail: '把盖着协会火漆的信送到北门驿站。', coins: 12 },
  ];
  const board = page.querySelector('#board');
  let boardLift = null;
  const entries = page.querySelector('#entries');
  const boardTitle = page.querySelector('#board-title');
  const speech = page.querySelector('#speech');
  const conversation = page.querySelector('.conversation');
  const take = page.querySelector('#take');
  const turnIn = page.querySelector('#turn-in');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const greeting = '冒险家，今天是来领份差事，还是来交差？';
  const finished = '今天的差事都办妥了。';
  let progress = {};
  let signedIn = false;

  // Some browsers disable storage for locally opened files.
  try {
    signedIn = offline && sessionStorage.getItem(sessionKey) === 'guest';
    if (signedIn) progress = JSON.parse(sessionStorage.getItem(progressKey)) || {};
  } catch {}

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
    page.querySelector('#hall-title').focus({ preventScroll: true });
  }

  const delivery = page.querySelector('#delivery');
  const sendDelivery = page.querySelector('#send-delivery');
  delivery.addEventListener('submit', async event => {
    event.preventDefault();
    if (delivery.inert || delivery.hidden || currentRole === 'reader') return;
    const quest = inspectedQuest;
    const {picture, note} = delivery.elements;
    const message = contractStatus;
    const file = picture.files[0];
    if (!note.value.trim()) { message.textContent = '请填写完成备注'; note.focus(); return; }
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      message.textContent = '请选择 5 MB 以内的 JPG、PNG 或 WebP 图片';
      return;
    }
    delivery.inert = sendDelivery.disabled = contractBusy = true;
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
      delivery.inert = sendDelivery.disabled = contractBusy = false;
      return;
    }
    delivery.hidden = sendDelivery.hidden = true;
    message.textContent = '任务已交付';
    await pause(3000);
    message.textContent = '';
    await sealContract();
    await closeBoard();
  });

  const contract = page.querySelector('#contract');
  const sign = page.querySelector('#sign');
  let contractBusy = false;
  const contractStatus = page.querySelector('#contract-status');
  let inspectedQuest;

  function remainingSlots(quest) {
    return Math.max(0, (quest.capacity ?? 1) - (quest.claimed ?? 0));
  }

  function inspectContract(quest, delivering) {
    inspectedQuest = quest;
    contract.classList.toggle('hand-in', delivering);
    delivery.reset();
    delivery.hidden = sendDelivery.hidden = !delivering || currentRole === 'reader';
    delivery.inert = sendDelivery.disabled = false;
    contract.classList.remove('folding','sealed','departing');
    contract.querySelector('.signature').hidden = true;
    contractStatus.classList.remove('visually-hidden');
    page.querySelector('#scroll-kind').textContent = delivering ? '协会交付回执' : '协会委托书';
    page.querySelector('#contract-title').textContent = quest.name;
    page.querySelector('#contract-detail').textContent = quest.detail;
    page.querySelector('#contract-reward').textContent = `委托报酬 · ${quest.coins} 铜币`;
    contract.querySelector('.wax').hidden = true;
    contractStatus.textContent = currentRole === 'reader' ? '只读账号可查阅委托。' : '';
    contractBusy = false;
    const full = remainingSlots(quest) === 0;
    sign.disabled = full;
    if (!delivering) {
      page.querySelector('#contract-reward').append(' · 剩余 ' + remainingSlots(quest) + ' 个名额');
      if (full) contractStatus.textContent = '任务名额已满';
    }
    sign.hidden = delivering || full || currentRole === 'reader';
    contract.showModal();
    page.querySelector('#contract-title').focus({preventScroll:true});
    contract.querySelector('.scroll-writing').scrollTop = 0;
  }

  contract.addEventListener('click', event => {
    if (contractBusy || event.target !== contract) return;
    const rect = contract.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) contract.close();
  });
  contract.addEventListener('cancel', event => { if (contractBusy) event.preventDefault(); });
  function drawSignature(nickname) {
    const signature = contract.querySelector('.signature');
    let hash = 2166136261;
    for (const char of nickname) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
    const curl = 5 + hash % 12;
    const tip = 6 + (hash >>> 8) % 11;
    const height = 2 + (hash >>> 16) % 10;
    const flourish = `M2 29 Q18 ${height} 27 19 C${30+curl} 34 9 34 19 18 S46 ${height} 53 18 Q69 34 80 12 Q${80-tip} 28 73 22 Q69 16 80 4`;
    for (const path of signature.querySelectorAll('path')) path.setAttribute('d', flourish);
    signature.querySelector('span').textContent = nickname;
    signature.classList.toggle('long-name', Array.from(nickname).length > 12);
    signature.hidden = false;
  }

  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  sign.addEventListener('click', async () => {
    if (sign.disabled || currentRole === 'reader') return;
    const quest = inspectedQuest;
    sign.disabled = contractBusy = true;
    let nickname = 'guest';
    try {
      if (!offline) nickname = (await guildRequest('action', { id: quest.id, action: 'take' })).nickname;
    } catch (problem) {
      contractBusy = false;
      if (problem.status === 409) {
        contract.close();
        await openBoard(false);
        return;
      }
      sign.disabled = [401,403].includes(problem.status);
      contractStatus.textContent = problem.message;
      return;
    }
    progress[quest.id] = 'taken';
    if (offline) saveProgress();
    page.querySelector('#scroll-kind').textContent = '协会委托契约';
    contractStatus.textContent = '契约已签订，委托已领取。';
    contractStatus.classList.add('visually-hidden');
    sign.hidden = true;
    drawSignature(nickname);
    await Promise.all(contract.querySelector('.signature').getAnimations({subtree:true}).map(effect => effect.finished));
    await pause(3000);
    await sealContract();
    speech.textContent = `「${quest.name}」就交给你了。办完来找我交差。`;
    await closeBoard();
  });

  async function sealContract() {
    contract.classList.add('folding');
    await Promise.all(contract.querySelector('.scroll-sheet').getAnimations({subtree:true}).map(effect => effect.finished));
    contract.classList.add('sealed');
    contract.querySelector('.wax').hidden = false;
    await pause(950);
    contract.classList.add('departing');
    await Promise.all(contract.getAnimations().map(effect => effect.finished));
    contract.close();
  }

  async function openBoard(delivering) {
    if (!offline) {
      try {
        const result = await guildRequest('quests');
        if (!signedIn) return;
        currentRole = result.role;
        page.querySelector('#manage').hidden = currentRole !== 'admin';
        quests = result.quests;
        progress = Object.fromEntries(quests.map(q => [q.id, q.status]));
      } catch (problem) {
        reportProblem(problem);
        return;
      }
    }
    boardTitle.textContent = delivering ? '交付任务' : '领取任务';
    entries.replaceChildren();
    const available = quests.filter(quest => delivering ? progress[quest.id] === 'taken' : !progress[quest.id] && remainingSlots(quest) > 0);
    for (const quest of available) {
      const plank = document.createElement('button');
      plank.type = 'button';
      plank.className = 'quest title-plank';
      plank.setAttribute('aria-haspopup', 'dialog');
      const mark = document.createElement('span');
      mark.className = 'illuminated';
      mark.textContent = quest.mark;
      plank.append(mark, document.createTextNode(quest.name));
      plank.addEventListener('click', () => inspectContract(quest, delivering));
      entries.append(plank);
    }
    if (!available.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      const message = document.createElement('p');
      message.textContent = !quests.length ? '暂无委托，等待管理员发布。' : allDone() ? finished : delivering ? '你还没接差事。' : '暂无可领取的委托。';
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
    if (!board.open || board.inert) return;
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
  page.querySelector('#lower').addEventListener('click', closeBoard);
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
    if (!page.isConnected) return;
    if (location.hash !== route) history.replaceState(null, '', route);
    login.hidden = signedIn;
    hall.hidden = !signedIn;
    page.querySelector('#rewards').hidden = offline;
    page.querySelector('#profile-link').hidden = offline;
    page.querySelector('#manage').hidden = offline || currentRole !== 'admin';
    page.querySelector('#online').hidden = !offline;
    document.title = (signedIn ? '酒馆吧台' : '登录') + ' · 巡天御风冒险家协会';
    if (moveFocus) (signedIn ? page.querySelector('#hall-title') : account).focus();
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
    startGuildMusic();
    arrive();
  });

  page.querySelector('#logout').addEventListener('click', async () => {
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
  window.addEventListener('hashchange', () => showPage(), {signal});
  speech.textContent = allDone() ? finished : greeting;
  async function initializeHall() {
    if (!offline) {
      page.querySelector('#login-hint').textContent = '使用管理员分配的协会账号登录';
      try { currentRole = (await guildRequest('me')).role; signedIn = true; }
      catch (problem) { if (problem.status !== 401) error.textContent = problem.message; }
    }
    showPage();
    if (page.isConnected && signedIn) startGuildMusic();
  }
  initializeHall();
}
