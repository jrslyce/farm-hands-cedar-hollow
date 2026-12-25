const key = 'farm.json'
const send = (status, body = null) =>
  new Response(body, { status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } })

async function authenticated(request, secret) {
  if (!secret) return false
  const bytes = new TextEncoder()
  const digest = async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.encode(value)))
  const [sent, expected] = await Promise.all([
    digest(request.headers.get('Authorization') || ''),
    digest('Bearer ' + secret),
  ])
  let diff = 0
  for (let i = 0; i < sent.length; i++) diff |= sent[i] ^ expected[i]
  return diff === 0
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/farm') return env.ASSETS.fetch(request)
    if (!(await authenticated(request, env.BACKUP_TOKEN))) return send(401)
    if (request.method === 'GET') {
      const object = await env.FARM.get(key)
      return object ? send(200, object.body) : send(404)
    }
    if (request.method !== 'PUT') return send(405)
    const size = Number(request.headers.get('Content-Length'))
    if (!size || size > 2 ** 20) return send(413)
    const snapshot = await request.json().catch(() => null)
    if (
      snapshot?.version !== 1 ||
      !Number.isSafeInteger(snapshot.tick) ||
      !snapshot.state?.vehicles?.tractor1 ||
      snapshot.state?.field?.length !== 110 ||
      !Array.isArray(snapshot.growth)
    )
      return send(400)
    await env.FARM.put(key, JSON.stringify(snapshot), { httpMetadata: { contentType: 'application/json' } })
    return send(204)
  },
}
