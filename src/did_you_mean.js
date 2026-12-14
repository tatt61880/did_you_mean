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
    arrToStr,
    strToArr,
    isJugglable,
    listupDidYouMean,
    groupCandidates,
    groupRotations,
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
      .toLowerCase();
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

  function listupDidYouMean(pat, targetBalls = null) {
    if (targetBalls !== null && (!Number.isInteger(targetBalls) || targetBalls < 0 || targetBalls > 35)) return [];
    if (!isPattern(pat) || pat.length === 0) return [];
    const unique = new Map();
    function add(method, trial) {
      unique.set(method + ':' + trial.join(','), [method, trial]);
    }

    const n = pat.length;
    const sum = pat.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) {
      if (targetBalls !== null && sum - pat[i] !== targetBalls * (n - 1)) continue;
      const trial = pat.slice();
      trial.splice(i, 1);
      if (isJugglable(trial)) add(TYPE.REMOVE, trial);
    }

    if (sum % n === 0 && (targetBalls === null || targetBalls === sum / n)) addReorders(pat, add);

    // 変更・挿入後の球数から、必要な高さを逆算する。
    const targets = targetBalls === null ? new Set([Math.floor(sum / n), Math.ceil(sum / n)]) : [targetBalls];
    for (const balls of targets) {
      const delta = balls * n - sum;
      if (delta !== 0) {
        for (let i = 0; i < n; i++) {
          const trial = pat.slice();
          if (targetBalls !== null && trial[i] + delta > 35) continue;
          trial[i] += delta;
          if (isJugglable(trial)) add(TYPE.CHANGE, trial);
        }
      }
      const height = balls * (n + 1) - sum;
      if (height < 0 || (targetBalls !== null && height > 35)) continue;
      for (let i = 0; i <= n; i++) {
        const trial = pat.slice();
        trial.splice(i, 0, height);
        if (isJugglable(trial)) add(TYPE.INSERT, trial);
      }
    }
    return Array.from(unique.values()).sort();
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
    return Array.from(candidates.values()).sort((a, b) => a.balls - b.balls || a.siteswap.localeCompare(b.siteswap));
  }
})();
