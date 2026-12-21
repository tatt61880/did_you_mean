(function () {
  'use strict';

  const TYPE = {
    REMOVE: '1字削除',
    CHANGE: '1字変更',
    INSERT: '1字挿入',
    MOVE: '1字移動',
    SWAP: '2字交換',
  };

  const api = {
    TYPE,
    normalizeSiteswap,
    parseSiteswapInput,
    createInputHistory,
    firstInvalidCharacter,
    arrToStr,
    strToArr,
    isJugglable,
    listupDidYouMean,
    groupCandidates,
    sortCandidates,
    groupRotations,
    nearbyExamples,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    Object.assign(window, api);
  }

  function normalizeSiteswap(str) {
    return str
      .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
      .replace(/\s/g, '')
      .replace(/[A-Z]/g, (char) => char.toLowerCase());
  }

  // 記号だけを取り除くと別の投げ方になり得るため、不正な入力は全体を拒否する。
  function parseSiteswapInput(text) {
    const value = normalizeSiteswap(text);
    return /^[0-9a-z]*$/.test(value) ? { value } : { invalid: firstInvalidCharacter(text) };
  }

  // 入力方法にかかわらず、確定した変更ごとに直前の値と選択範囲を記録する。
  function createInputHistory() {
    const past = [];
    const future = [];
    return {
      get canUndo() {
        return past.length > 0;
      },
      get canRedo() {
        return future.length > 0;
      },
      record(before, value) {
        if (before.value === value) return;
        past.push(before);
        future.length = 0;
      },
      undo(current) {
        if (!past.length) return current;
        future.push(current);
        return past.pop();
      },
      redo(current) {
        if (!future.length) return current;
        past.push(current);
        return future.pop();
      },
      clear() {
        past.length = 0;
        future.length = 0;
      },
    };
  }

  function firstInvalidCharacter(input) {
    // 半角への変換や空白の取り除きで、元の入力中の位置を失わないようにする。
    let position = 0;
    for (const character of input) {
      position++;
      if (!/^[0-9a-z]?$/.test(normalizeSiteswap(character))) return { position, character };
    }
    return null;
  }

  function isPattern(arr) {
    if (!Array.isArray(arr)) return false;
    for (const value of arr) {
      if (!Number.isSafeInteger(value) || value < 0) return false;
    }
    return true;
  }

  function arrToStr(arr) {
    if (!isPattern(arr)) return null;
    return arr
      .map((value) => {
        if (value <= 35) return value.toString(36);
        return '<z+' + (value - 35) + '>';
      })
      .join('');
  }

  function strToArr(str) {
    if (typeof str !== 'string' || !/^[0-9a-z]*$/.test(str)) return null;
    return Array.from(str, (char) => parseInt(char, 36));
  }

  // ジャグリング可能なサイトスワップになっているか否かを判定する。※引数は文字列ではなく、数字の配列。
  function isJugglable(arr) {
    if (!isPattern(arr) || arr.length === 0) {
      return false;
    }
    const checkArr = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] < 0) {
        // 負の数が入っているものは「ジャグリング不可」とする。
        return false;
      }
      const index = (arr[i] + i) % arr.length;
      if (checkArr[index] !== undefined) {
        return false;
      } else {
        checkArr[index] = 1;
      }
    }
    return true;
  }

  // 交換・移動で変わる2か所だけを更新し、着地の埋まった時刻数で判定する。
  function addReorders(pat, add) {
    const n = pat.length;
    const counts = new Array(n).fill(0);
    let occupied = 0;
    const trial = pat.slice();
    function change(i, delta) {
      const landing = (i + trial[i]) % n;
      if (counts[landing] === 0) occupied++;
      counts[landing] += delta;
      if (counts[landing] === 0) occupied--;
    }
    function swap(i, j) {
      change(i, -1);
      change(j, -1);
      [trial[i], trial[j]] = [trial[j], trial[i]];
      change(i, 1);
      change(j, 1);
    }
    for (let i = 0; i < n; i++) change(i, 1);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        swap(i, j);
        if (occupied === n) add(TYPE.SWAP, trial.slice());
        swap(i, j);
      }

      // 1文字ずつ移動先をずらし、各方向の終端で元の列に戻す。隣の文字との交換は上で扱う。
      for (const step of [-1, 1]) {
        let j = i;
        while (j + step >= 0 && j + step < n) {
          swap(j, j + step);
          j += step;
          if (Math.abs(j - i) > 1 && occupied === n) add(TYPE.MOVE, trial.slice());
        }
        while (j !== i) {
          swap(j, j - step);
          j -= step;
        }
      }
    }
  }

  function listupDidYouMean(pat) {
    if (!isPattern(pat) || pat.length === 0) return [];
    const unique = new Map();
    function add(method, trial) {
      unique.set(method + ':' + trial.join(','), [method, trial]);
    }

    const n = pat.length;
    const sum = pat.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) {
      const trial = pat.slice();
      trial.splice(i, 1);
      if (isJugglable(trial)) add(TYPE.REMOVE, trial);
    }

    if (sum % n === 0) addReorders(pat, add);

    // 変更・挿入後の球数から、必要な高さを逆算する。
    const targets = new Set([Math.floor(sum / n), Math.ceil(sum / n)]);
    for (const balls of targets) {
      const delta = balls * n - sum;
      if (delta !== 0) {
        for (let i = 0; i < n; i++) {
          const trial = pat.slice();
          trial[i] += delta;
          if (isJugglable(trial)) add(TYPE.CHANGE, trial);
        }
      }
      const height = balls * (n + 1) - sum;
      if (height < 0) continue;
      for (let i = 0; i <= n; i++) {
        const trial = pat.slice();
        trial.splice(i, 0, height);
        if (isJugglable(trial)) add(TYPE.INSERT, trial);
      }
    }
    return Array.from(unique.values()).sort();
  }

  // 同じ着地時刻に複数の投げがあれば、1投を残して他を空いた時刻に振り分ける。
  // 周期36以下ではどの時刻にも0〜35で届き、重複した投げの数だけ変えれば済む。
  function fillMissingLandings(pat) {
    const n = pat.length;
    const used = new Set();
    const example = pat.slice();
    const conflicts = [];
    for (let i = 0; i < n; i++) {
      const landing = (i + pat[i]) % n;
      if (used.has(landing)) conflicts.push(i);
      used.add(landing);
    }
    for (const i of conflicts) {
      let best = null;
      for (let h = 0; h <= 35; h++) {
        if (used.has((i + h) % n)) continue;
        if (best === null || Math.abs(h - pat[i]) < Math.abs(best - pat[i])) best = h;
      }
      if (best === null) return null;
      example[i] = best;
      used.add((i + best) % n);
    }
    return example;
  }

  // 同じ高さを並べた列から、総和を変えずに2投の着地を入れ替える。
  // 元と一致した投げは固定し、残った位置でさらに一致する組を探す。
  function matchBallCount(pat, balls) {
    const n = pat.length;
    const trial = new Array(n).fill(balls);
    for (let i = 0; i < n; i++) {
      if (trial[i] === pat[i]) continue;
      for (let j = 0; j < n; j++) {
        if (i === j || trial[j] === pat[j] || (j + trial[j]) % n !== (i + pat[i]) % n) continue;
        const other = trial[i] + trial[j] - pat[i];
        if (other < 0 || other > 35) continue;
        trial[i] = pat[i];
        trial[j] = other;
        break;
      }
    }
    return trial;
  }

  // 8文字までなら、高さをすべて残した並べ替えも試せる。循環移動で先頭は固定できる。
  function rearrange(pat) {
    if (pat.length > 8) return null;
    const trial = [pat[0]];
    const used = new Set([pat[0] % pat.length]);
    function visit(rest) {
      if (!rest.length) return true;
      for (const h of new Set(rest)) {
        const landing = (trial.length + h) % pat.length;
        if (used.has(landing)) continue;
        used.add(landing);
        trial.push(h);
        const next = rest.slice();
        next.splice(next.indexOf(h), 1);
        if (visit(next)) return true;
        trial.pop();
        used.delete(landing);
      }
      return false;
    }
    return visit(pat.slice(1)) ? trial : null;
  }

  function nearbyExamples(pat) {
    if (!isPattern(pat) || !pat.length || pat.length > 100 || pat.some((h) => h > 35)) return [];
    const average = pat.reduce((sum, h) => sum + h, 0) / pat.length;
    const example = fillMissingLandings(pat) ?? matchBallCount(pat, Math.round(average));
    const changed = example.filter((h, i) => h !== pat[i]).length;
    const entries = changed ? [[changed + '字変更', example]] : [];
    if (Number.isInteger(average)) {
      const other = rearrange(pat);
      if (other && other.some((h, i) => h !== pat[i])) entries.push(['並べ替え', other]);
    }
    return groupCandidates(entries);
  }

  // 循環移動のうち辞書順で最小の綴りをキーとし、コピー用の元の綴りと変更方法は残す。
  function groupRotations(candidates) {
    const groups = new Map();
    for (const candidate of candidates) {
      const s = candidate.siteswap;
      let key = s;
      for (let i = 1; i < s.length; i++) {
        const rotation = s.slice(i) + s.slice(0, i);
        if (rotation < key) key = rotation;
      }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(candidate);
    }
    return [...groups.values()];
  }

  // 同じ候補をまとめ、複数の操作で見つかった場合は操作名をすべて残す。
  function groupCandidates(entries) {
    const candidates = new Map();
    for (const [method, pattern] of entries) {
      // 0〜9・a〜zで表せない候補は、従来どおり表示対象から除く。
      if (pattern.some((value) => value > 35)) continue;
      const siteswap = arrToStr(pattern);
      if (!candidates.has(siteswap)) {
        const balls = pattern.reduce((sum, value) => sum + value, 0);
        candidates.set(siteswap, {
          siteswap,
          balls: balls / pattern.length,
          methods: [],
        });
      }
      const candidate = candidates.get(siteswap);
      if (!candidate.methods.includes(method)) candidate.methods.push(method);
    }
    return sortCandidates(candidates.values());
  }

  // 変更内容は概要の掲載順。複数の方法がある場合は先頭の表示を使う。
  const methodOrder = [...Object.values(TYPE), '並べ替え'];
  function methodRank(method) {
    return methodOrder.indexOf(method.endsWith('字変更') ? TYPE.CHANGE : method);
  }

  function sortCandidates(candidates, key = 'balls', descending = false) {
    const direction = descending ? -1 : 1;
    return [...candidates].sort((a, b) => {
      if (key === 'siteswap') return direction * a.siteswap.localeCompare(b.siteswap);
      const diff = key === 'methods' ? methodRank(a.methods[0]) - methodRank(b.methods[0]) : a.balls - b.balls;
      return direction * diff || a.siteswap.localeCompare(b.siteswap);
    });
  }
})();
