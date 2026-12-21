(function () {
  'use strict';

  const maxLength = 100;
  const jmjsURL = 'https://yuji-k64613.github.io/jmjs/jmjs.html';

  document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('search-form');
    const input = document.getElementById('siteswap');
    const inputNotice = document.getElementById('input-notice');
    let candidates = [];
    let groups = [];
    let grouped = false;
    const groupOption = document.getElementById('group-option');
    const groupRotations = document.getElementById('group-rotations');
    const status = document.getElementById('result-status');
    const staleStatus = document.getElementById('stale-status');
    const results = document.getElementById('results');
    const body = document.getElementById('result-body');
    const sortButtons = document.querySelectorAll('#result-table [data-sort]');
    let sortKey = 'balls';
    let descending = false;
    const copyStatus = document.getElementById('copy-status');
    const copyURL = document.getElementById('copy-url');
    const share = document.getElementById('share');
    const manualURL = document.getElementById('manual-url');
    let lastNotice = copyStatus;
    let copyRequest = 0;
    const undo = document.getElementById('undo');
    const redo = document.getElementById('redo');
    const edits = window.createInputHistory();
    let composing = false;
    let beforeEdit = { value: '', start: 0, end: 0 };
    let searchedValue = '';

    // キャレットだけを基準にスクロールするブラウザーでも、入力欄全体を表示する。
    input.addEventListener('focus', () => {
      requestAnimationFrame(() => {
        if (document.activeElement === input) input.scrollIntoView({ block: 'nearest' });
      });
    });

    function snapshot() {
      return { value: input.value, start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection };
    }

    function setInput(state) {
      input.value = state.value;
      input.setSelectionRange(state.start, state.end, state.direction);
    }

    function restoreInput(message) {
      setInput(beforeEdit);
      inputNotice.textContent = message;
    }

    function invalidTextError(source, text, { position, character }) {
      // 抜粋する場合も、文字位置は空白を含む元の文字列の先頭から数える。
      const chars = Array.from(text);
      const radius = 10;
      const start = chars.length > 2 * radius + 1 ? Math.max(0, position - 1 - radius) : 0;
      const end = start + 2 * radius + 1;
      const excerpt = chars
        .slice(start, end)
        .join('')
        .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '□');
      const preview = (start ? '…' : '') + excerpt + (chars.length > end ? '…' : '');
      const target = `${source}「${preview}」`;
      if (start) return `${target}にある${describeCharacter(character)}は使えません（元の文字列の${position}文字目）。`;
      return `${target}の${position}文字目にある${describeCharacter(character)}は使えません。`;
    }

    function checkInsertion(event, text) {
      if (!text || !event.cancelable || composing) return;
      const { value, invalid } = window.parseSiteswapInput(text);
      if (invalid) {
        event.preventDefault();
        inputNotice.textContent =
          event.type === 'paste' || event.inputType === 'insertFromPaste'
            ? invalidTextError('貼り付けようとした文字列', text, invalid)
            : `${describeCharacter(invalid.character)}は使えません。`;
      } else if (!value) {
        event.preventDefault();
        inputNotice.textContent = '';
      } else if (value !== text && (event.inputType === 'insertText' || event.inputType === 'insertFromPaste')) {
        // 変換後の文字列を挿入する。未対応ならinputで変換する。
        try {
          if (document.execCommand?.('insertText', false, value)) event.preventDefault();
        } catch {}
      }
    }

    input.addEventListener('paste', (event) => checkInsertion(event, event.clipboardData?.getData('text/plain')));
    input.addEventListener('beforeinput', (event) => {
      stopRepeat();
      if (composing || event.isComposing) return;
      beforeEdit = snapshot();
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        if (event.cancelable) {
          event.preventDefault();
          moveHistory(event.inputType === 'historyUndo' ? undo : redo);
        }
        return;
      }
      checkInsertion(event, event.data);
    });
    input.addEventListener('compositionstart', () => {
      stopRepeat();
      beforeEdit = snapshot();
      composing = true;
    });
    input.addEventListener('compositionend', (event) => {
      composing = false;
      const { value, start, end } = beforeEdit;
      // 変換のキャンセルや空白だけの確定で、選択していた文字を失わないようにする。
      if (!event.data?.trim() && window.normalizeSiteswap(input.value) === value.slice(0, start) + value.slice(end)) {
        restoreInput('');
        return;
      }
      finishInput();
    });
    input.addEventListener('input', (event) => {
      if (composing || event.isComposing) return;
      // beforeinputをキャンセルできない場合も、ブラウザーと二重に取り消さない。
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        setInput(beforeEdit);
        moveHistory(event.inputType === 'historyUndo' ? undo : redo);
        return;
      }
      if (event.inputType === 'insertFromComposition' && input.value === beforeEdit.value) return;
      finishInput();
    });

    function finishInput() {
      const raw = input.value;
      const { value, invalid } = window.parseSiteswapInput(raw);
      if (invalid) {
        restoreInput(`${describeCharacter(invalid.character)}は使えません。`);
        return;
      }
      if (value !== raw) {
        const start = window.normalizeSiteswap(raw.slice(0, input.selectionStart)).length;
        const end = window.normalizeSiteswap(raw.slice(0, input.selectionEnd)).length;
        const direction = input.selectionDirection;
        input.value = value;
        input.setSelectionRange(start, end, direction);
      }
      edits.record(beforeEdit, value);
      onSiteswapChange();
    }

    form.addEventListener('submit', (event) => {
      stopRepeat();
      event.preventDefault();
      if (composing) return;
      inputNotice.textContent = '';
      if (search()) updateURL(searchedValue);
    });

    function updateHistoryButtons() {
      undo.disabled = !edits.canUndo;
      redo.disabled = !edits.canRedo;
    }

    function replaceInput(text) {
      stopRepeat();
      if (composing) return;
      edits.record(snapshot(), text);
      input.value = text;
      onSiteswapChange();
      input.focus();
    }

    function moveHistory(button) {
      if (composing || button.disabled) return false;
      const state = button === undo ? edits.undo(snapshot()) : edits.redo(snapshot());
      setInput(state);
      onSiteswapChange();
      return !button.disabled;
    }

    document.addEventListener('keydown', (event) => {
      // 履歴の端でボタンが無効になり、フォーカスがbodyに移った後も受け付ける。
      if (event.target !== document.body && !form.contains(event.target)) return;
      if (composing || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      stopRepeat();
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        moveHistory(event.shiftKey ? redo : undo);
      } else if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        moveHistory(redo);
      }
    });
    const stopRepeat = setupHistoryButtons([undo, redo], moveHistory);
    updateHistoryButtons();
    document.getElementById('clear').addEventListener('click', () => replaceInput(''));
    for (const button of form.querySelectorAll('[data-example]')) {
      button.addEventListener('click', () => replaceInput(button.dataset.example));
    }
    copyURL.addEventListener('click', () => {
      copyText(searchURL(searchedValue, true).href, '検索URL');
    });
    groupRotations.addEventListener('change', syncResults);
    for (const button of sortButtons) {
      button.addEventListener('click', () => {
        descending = sortKey === button.dataset.sort && !descending;
        sortKey = button.dataset.sort;
        for (const other of sortButtons) other.parentElement.removeAttribute('aria-sort');
        button.parentElement.setAttribute('aria-sort', descending ? 'descending' : 'ascending');
        updateResults(window.sortCandidates(candidates, sortKey, descending));
      });
    }
    // フォームの値がブラウザーによって復元された後に、表示と検索条件をそろえる。
    window.addEventListener('popstate', () => setTimeout(readURL, 0));
    window.addEventListener('pageshow', () => setTimeout(syncResults, 0));
    if (new URLSearchParams(location.search).has('ss')) readURL();
    else if (input.value) finishInput();

    function onSiteswapChange() {
      beforeEdit = snapshot();
      updateHistoryButtons();
      inputNotice.textContent = '';
      if (status.classList.contains('error')) resetResults();
      syncResults();
    }

    function syncResults() {
      if (!searchedValue) return;
      const value = window.normalizeSiteswap(input.value);
      const stale = value !== searchedValue;
      staleStatus.hidden = !stale || value === '';
      if (stale !== status.hidden || stale !== copyURL.disabled) {
        clearCopyNotice();
        status.hidden = stale;
        results.hidden = stale || !candidates.length;
        groupOption.hidden = stale || groups.length === candidates.length;
        setSharing(!stale);
      }
      if (!groupOption.hidden && grouped !== groupRotations.checked) renderCandidates();
    }

    function clearCopyNotice() {
      copyRequest++;
      manualURL.hidden = true;
      manualURL.value = '';
      lastNotice.textContent = '';
    }

    function resetResults() {
      clearCopyNotice();
      status.hidden = false;
      staleStatus.hidden = true;
      body.replaceChildren();
      results.hidden = true;
      groupOption.hidden = true;
      candidates = [];
      groups = [];
      status.textContent = '';
      status.classList.remove('error');
      setSharing(false);
      input.removeAttribute('aria-invalid');
      searchedValue = '';
    }

    function searchURL(value, shareable = false) {
      const url =
        shareable && location.protocol === 'file:' ? new URL('https://tatt61880.github.io/did_you_mean/') : new URL(location.href);
      if (shareable) {
        url.search = '';
        url.hash = '';
      }
      if (value === '') url.searchParams.delete('ss');
      else url.searchParams.set('ss', value);
      // 以前の検索URLに含まれるボール数の指定は引き継がない。
      url.searchParams.delete('balls');
      return url;
    }

    function setSharing(enabled) {
      copyURL.disabled = !enabled;
      share.hidden = !enabled;
      if (!enabled) {
        share.removeAttribute('href');
        return;
      }
      const shareURL = new URL('https://twitter.com/intent/tweet');
      shareURL.searchParams.set('text', 'もしかしてサイトスワップ: ' + searchedValue);
      shareURL.searchParams.set('url', searchURL(searchedValue, true).href);
      share.href = shareURL.href;
    }

    function updateURL(value) {
      const url = searchURL(value);
      if (url.href !== location.href) history.pushState(null, '', url);
    }

    function readURL() {
      stopRepeat();
      edits.clear();
      updateHistoryButtons();
      inputNotice.textContent = '';
      const params = new URL(location.href).searchParams;
      const value = params.get('ss');
      input.value = '';
      if (value === null) resetResults();
      else search(value, 'URLで指定された文字列');
      beforeEdit = snapshot();
    }

    function search(raw = input.value, source = '入力した文字列') {
      resetResults();
      const { value, invalid } = window.parseSiteswapInput(raw);
      if (invalid) {
        return showError(invalidTextError(source, raw, invalid) + '半角の0〜9・a〜zで入力してください。');
      }
      if (value === '') return showError('サイトスワップを入力してください。');
      input.value = value;
      if (value.length > maxLength + 1) {
        return showError('候補検索は100文字、成立判定は101文字までです。');
      }
      const pattern = window.strToArr(value);
      searchedValue = value;
      setSharing(true);

      if (window.isJugglable(pattern)) {
        const count = pattern.reduce((a, b) => a + b, 0) / pattern.length;
        status.append(`「${value}」は${count}個のボールでジャグリング可能です。 `, createViewerLink(value));
        return true;
      }
      status.textContent = '「' + value + '」はジャグリングできません。';
      if (value.length > maxLength) {
        status.append('候補を探せるのは100文字までです。');
        return true;
      }

      let found = window.groupCandidates(window.listupDidYouMean(pattern));
      if (found.length === 0) {
        found = window.nearbyExamples(pattern);
        status.append('通常の探索範囲では候補が見つかりませんでした。同じ文字数で成立する例を表示します。');
      } else {
        status.append(`候補が${found.length}件見つかりました。`);
        status.append(document.createElement('br'), '探索範囲を限定しているため、すべての候補が見つかるとは限りません。');
      }
      // 取得時点ではボール数の昇順。同じページでの次の検索にも選択した順序を使う。
      updateResults(sortKey === 'balls' && !descending ? found : window.sortCandidates(found, sortKey, descending));
      return true;
    }

    function updateResults(ordered) {
      candidates = ordered;
      groups = window.groupRotations(candidates);
      groupOption.hidden = groups.length === candidates.length;
      renderCandidates();
    }

    function renderCandidates() {
      clearCopyNotice();
      grouped = groupRotations.checked && !groupOption.hidden;
      const fragment = document.createDocumentFragment();
      for (const group of grouped ? groups : candidates.map((candidate) => [candidate])) {
        for (const [index, candidate] of group.entries()) {
          const row = document.createElement('tr');
          const code = document.createElement('code');
          code.textContent = candidate.siteswap;
          row.insertCell().append(code);
          if (index === 0) {
            if (grouped) row.className = 'group-start';
            const balls = row.insertCell();
            balls.className = 'balls';
            balls.textContent = candidate.balls;
            balls.rowSpan = group.length;
          }
          const methods = row.insertCell();
          for (const method of candidate.methods) {
            const badge = document.createElement('span');
            badge.className = 'method';
            badge.textContent = method;
            methods.append(badge);
          }
          const actions = document.createElement('div');
          actions.className = 'row-actions';
          const copy = document.createElement('button');
          copy.type = 'button';
          copy.className = 'copy-button';
          copy.textContent = 'コピー';
          copy.setAttribute('aria-label', candidate.siteswap + 'をコピー');
          const notice = document.createElement('span');
          notice.className = 'copy-notice';
          notice.setAttribute('role', 'status');
          copy.addEventListener('click', () => copyText(candidate.siteswap, '候補', notice, code));
          actions.append(copy, createViewerLink(candidate.siteswap), notice);
          row.insertCell().append(actions);
          fragment.append(row);
        }
      }
      body.replaceChildren(fragment);
      results.hidden = !candidates.length;
    }

    function describeCharacter(character) {
      if (!/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{M}\p{White_Space}\u2800]/u.test(character)) {
        return `「${character}」`;
      }
      const names = {
        0xad: 'ソフトハイフン',
        0x200b: 'ゼロ幅スペース',
        0x200c: 'ゼロ幅非接合子',
        0x200d: 'ゼロ幅接合子',
        0x200e: '左から右へのマーク',
        0x200f: '右から左へのマーク',
        0x2060: '単語結合子',
        0x2800: '点字の空白',
      };
      const code = character.codePointAt(0);
      return `${names[code] || '見えにくい文字'}（U+${code.toString(16).toUpperCase().padStart(4, '0')}）`;
    }

    function showError(message) {
      status.textContent = message;
      status.classList.add('error');
      input.setAttribute('aria-invalid', 'true');
      return false;
    }

    async function copyText(text, label, notice = copyStatus, code = null) {
      manualURL.hidden = true;
      lastNotice.textContent = '';
      lastNotice = notice;
      const request = ++copyRequest;
      let copied = false;
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(text);
          copied = true;
        } catch {
          // 権限などでコピーできない場合は従来のコピー方法も試す。
        }
      }
      if (request !== copyRequest) return;
      if (!copied) {
        const previousFocus = document.activeElement;
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.className = 'clipboard-text';
        textarea.readOnly = true;
        document.body.append(textarea);
        textarea.select();
        try {
          copied = document.execCommand('copy');
        } catch {
          copied = false;
        }
        textarea.remove();
        if (previousFocus) previousFocus.focus({ preventScroll: true });
      }
      if (request !== copyRequest) return;
      if (copied) {
        notice.textContent = label + 'をコピーしました。';
        setTimeout(() => {
          if (request === copyRequest) notice.textContent = '';
        }, 2500);
        return;
      }
      if (code) {
        window.getSelection()?.selectAllChildren(code);
      } else {
        manualURL.value = text;
        manualURL.hidden = false;
        manualURL.focus();
        manualURL.select();
      }
      notice.textContent = '選択した文字列を手動でコピーしてください。';
    }

    function createViewerLink(value) {
      const link = document.createElement('a');
      const url = new URL(jmjsURL);
      url.searchParams.set('siteswap', value);
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = '動きを見る';
      link.setAttribute('aria-label', value + 'の動きを見る（新しいタブ）');
      return link;
    }
  });

  function setupHistoryButtons(buttons, step) {
    let press = null;
    let timer;

    function stop() {
      clearTimeout(timer);
      press?.button.classList.remove('is-held');
      press = null;
    }

    function start(button, pointerId, key) {
      press = { button, pointerId, key };
      button.classList.add('is-held');
      function advance(delay) {
        if (!step(button) || !press) return stop();
        timer = setTimeout(() => advance(140), delay);
      }
      advance(400);
    }

    for (const button of buttons) {
      button.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || button.disabled || press) return;
        event.preventDefault();
        // 指がボタンの外に出ても、離すまで同じボタンを操作する。
        button.setPointerCapture(event.pointerId);
        start(button, event.pointerId, null);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(type, (event) => {
          if (press?.pointerId === event.pointerId) stop();
        });
      }
      // 画面回転で指の下に移動した別のボタンに、タップ由来のclickを送らせない。
      button.addEventListener(
        'touchend',
        (event) => {
          if (event.cancelable) event.preventDefault();
        },
        { passive: false },
      );
      button.addEventListener('contextmenu', (event) => event.preventDefault());
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat && !press) start(button, null, event.key);
      });
      button.addEventListener('keyup', (event) => {
        if (press?.key !== event.key) return;
        event.preventDefault();
        stop();
      });
      button.addEventListener('blur', () => {
        if (press?.button === button && press.key) stop();
      });
      // ポインターとキーは押した時点で処理済み。支援技術からのクリックは受け付ける。
      button.addEventListener('click', (event) => {
        if (!press && event.detail === 0 && !event.pointerType) step(button);
      });
    }
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    window.matchMedia('(orientation: portrait)').addEventListener('change', stop);
    window.screen.orientation?.addEventListener('change', stop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    });
    return stop;
  }
})();
