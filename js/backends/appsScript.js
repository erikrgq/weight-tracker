/* Google Apps Script web app backend (the Google Sheet). */
export function createAppsScript(url) {
  let key = '';
  return {
    setKey(k) { key = k || ''; },
    async call(action, payload) {
      if (!url) throw new Error('config.js has no API address yet');
      let res;
      if (action === 'load') res = await fetch(`${url}?action=load&key=${encodeURIComponent(key)}`);
      else res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                                    body: JSON.stringify({ key, action, ...payload }) });
      if (!res.ok) throw new Error('Network error ' + res.status);
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      return data;
    }
  };
}
