import { initAuthCreds, BufferJSON, proto } from '@whiskeysockets/baileys';

const TABELA = 'whatsapp_sessao';
const LOTE = 100;

export async function usarAuthSupabase(url, chaveSecreta) {
  const base = `${url.replace(/\/+$/, '')}/rest/v1/${TABELA}`;
  const headers = { apikey: chaveSecreta, 'Content-Type': 'application/json' };
  // Chaves antigas (JWT) também precisam do Authorization
  if (chaveSecreta.startsWith('eyJ')) headers.Authorization = `Bearer ${chaveSecreta}`;

  async function chamar(query, opcoes = {}) {
    const res = await fetch(base + query, {
      ...opcoes,
      headers: { ...headers, ...opcoes.headers },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
    return res;
  }

  const filtro = (chaves) =>
    `chave=in.(${encodeURIComponent(chaves.map((c) => `"${c}"`).join(','))})`;

  const emLotes = (lista) =>
    Array.from({ length: Math.ceil(lista.length / LOTE) }, (_, i) => lista.slice(i * LOTE, (i + 1) * LOTE));

  async function ler(chaves) {
    const valores = {};
    for (const lote of emLotes(chaves)) {
      const res = await chamar(`?select=chave,valor&${filtro(lote)}`);
      for (const linha of await res.json()) {
        valores[linha.chave] = JSON.parse(linha.valor, BufferJSON.reviver);
      }
    }
    return valores;
  }

  async function gravar(entradas) {
    for (const lote of emLotes(entradas)) {
      await chamar('', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify(lote.map(([chave, valor]) => ({ chave, valor: JSON.stringify(valor, BufferJSON.replacer) }))),
      });
    }
  }

  async function apagar(chaves) {
    for (const lote of emLotes(chaves)) {
      await chamar(`?${filtro(lote)}`, { method: 'DELETE' });
    }
  }

  // Se a leitura falhar, o erro sobe: criar credenciais novas aqui apagaria a sessão salva
  const creds = (await ler(['creds'])).creds || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (tipo, ids) => {
          const salvos = await ler(ids.map((id) => `${tipo}-${id}`));
          const resultado = {};
          for (const id of ids) {
            let valor = salvos[`${tipo}-${id}`];
            if (valor && tipo === 'app-state-sync-key') {
              valor = proto.Message.AppStateSyncKeyData.fromObject(valor);
            }
            resultado[id] = valor;
          }
          return resultado;
        },
        set: async (dados) => {
          const novos = [];
          const removidos = [];
          for (const [tipo, itens] of Object.entries(dados)) {
            for (const [id, valor] of Object.entries(itens)) {
              if (valor) novos.push([`${tipo}-${id}`, valor]);
              else removidos.push(`${tipo}-${id}`);
            }
          }
          await gravar(novos);
          await apagar(removidos);
        },
      },
    },
    saveCreds: () => gravar([['creds', creds]]),
    limpar: () => chamar('?chave=not.is.null', { method: 'DELETE' }),
  };
}
