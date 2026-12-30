export type Match = { from: number; to: number; groups?: string[] };
type Query = { source: string; term: string; exact: boolean; word: boolean; regex: boolean };
type Result = Match[] | string;

// This function also runs in a disposable worker. Keep it self-contained.
function scan({source, term, exact, word, regex}: Query): Result {
  const pattern = regex ? term : term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const letter = '[\\p{L}\\p{M}\\p{N}_]';
  try {
    const re = new RegExp(word ? '(?<!'+letter+')(?:'+pattern+')(?!'+letter+')' : pattern, exact ? 'gmu' : 'gimu');
    const matches: Match[] = [];
    for (const match of source.matchAll(re)) {
      if (matches.length >= 100000) return 'Too many matches';
      matches.push({from: match.index!, to: match.index! + match[0].length, groups: regex ? match.slice() : undefined});
    }
    return matches;
  } catch {
    return 'Invalid regex';
  }
}

export function search(query: Query, done: (result: Result) => void) {
  if (!query.regex) {
    done(scan(query));
    return;
  }
  // An expensive user expression must never block the webview or extension host.
  const script = 'onmessage = e => postMessage((' + scan.toString() + ')(e.data))';
  const url = URL.createObjectURL(new Blob([script], {type:'text/javascript'}));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  const timeout = window.setTimeout(() => finish('Search timed out'), 1500);
  function stop() {
    clearTimeout(timeout);
    worker.terminate();
  }
  function finish(result: Result) {
    stop();
    done(result);
  }
  worker.onmessage = event => finish(event.data);
  worker.onerror = () => finish('Search failed');
  worker.postMessage(query);
  return stop;
}

export function replaceMatches(source: string, matches: Match[], value: string) {
  const pieces: string[] = [];
  let end = 0;
  for (const {from,to,groups} of matches) {
    const insert = groups ? value.replace(/\$(\$|&|\d{1,2})/g, (raw, key) => {
      if (key === '$') return '$';
      const index = key === '&' ? 0 : Number(key);
      return index < groups.length ? groups[index] ?? '' : raw;
    }) : value;
    pieces.push(source.slice(end, from), insert);
    end = to;
  }
  pieces.push(source.slice(end));
  return pieces.join('');
}
