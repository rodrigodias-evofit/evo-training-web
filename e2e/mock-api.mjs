// Servidor falso da API para os testes (porta 4317). Só para teste.
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_API_PORT ?? 4317);
const EMAIL = 'aluno@exemplo.test';
const PASSWORD = 'senha-de-teste-10';

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') return send(res, 200, { ok: true });
  if (req.method === 'POST' && req.url === '/v1/auth/login') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw); } catch { /* corpo inválido cai em 401 */ }
      if (body.email === EMAIL && body.password === PASSWORD) {
        return send(res, 200, {
          token: 'token-falso-de-teste',
          user: { id: 'u-1', name: 'Aluno Exemplo', email: EMAIL, roles: { admin: false, coach: true, athlete: false } },
          team: { name: 'Equipe Exemplo', accentHex: null },
        });
      }
      return send(res, 401, { error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'E-mail ou senha incorretos.', requestId: 'req-mock' } });
    });
    return;
  }
  send(res, 404, { error: { code: 'NOT_FOUND', message: 'Rota inexistente.', requestId: 'req-mock' } });
}).listen(PORT, '127.0.0.1', () => console.log(`mock-api em http://127.0.0.1:${PORT}`));
