// Cloudflare Worker：把 houzyhome.com/api/factory 转到工厂链接的后台，让连不上 Supabase 的中国工厂也能用。
// 只转这一个地址，不带任何密钥，也不缓存。路由填 houzyhome.com/api/factory*
// 没装这个中转时，网页会自己改走直连，不影响马来西亚的工厂。
const TARGET = 'https://csabbxiijzghooppayae.supabase.co/functions/v1/factory-link';
export default {
  async fetch(request) {
    const from = new URL(request.url);
    if (from.pathname !== '/api/factory') return new Response('Not found', { status: 404 });
    const headers = new Headers();
    for (const k of ['content-type', 'x-link', 'x-device']) if (request.headers.has(k)) headers.set(k, request.headers.get(k));
    return fetch(TARGET + from.search, { method: request.method, headers, body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body });
  },
};
