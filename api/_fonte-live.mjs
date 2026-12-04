//  Garante que a ORIGEM da live existe no Bitrix antes do card nascer.
//
//  Por que existe (04/12/2026): o código da origem é inventado AQUI, no nosso
//  código (`sourceId` em src/data/live-<rota>.ts, campo fixo `source_id` nos
//  formulários). Se esse código não estiver cadastrado na lista de Origens do
//  portal, o Bitrix NÃO dá erro: aceita a string, e o card nasce sem origem —
//  o lead entra na coluna certa mas desaparece de todo relatório por origem.
//  Foi o que aconteceu com LIVE_TURQUIA e LIVE_JAPAO (conferido em 17/09, viraram
//  o mapa FONTE_CADASTRADA) e o motivo de LIVE_CHINA e [Pacote Japão] - Live
//  terem precisado ser criadas à mão na tela do Bitrix.
//
//  Em vez de depender de alguém lembrar de criar, cada código novo se cadastra
//  sozinho no primeiro lead. Mesmo padrão de `garantirFonte` em
//  setur-unificado/api/_fonte-indicacao.mjs.
//
//  Falha aberta, sempre: se a consulta ou a criação falharem, devolvemos o
//  código do mesmo jeito e o card nasce como nascia antes. Nunca trava o lead.

// Só mexemos no que é NOSSO: os códigos LIVE_* que escrevemos no código.
// `UC_xxxxxx` e os numéricos ('24', '34', '39') são gerados pelo próprio portal
// — já existem, e consultar seria chamada à toa. 'WEB' é o genérico.
const NOSSO_CODIGO = /^LIVE_[A-Z0-9_]{1,45}$/

// Por instância da função (a Vercel reaproveita): uma vez conferida, não
// consultamos de novo. Nas lives movimentadas isso corta 2 chamadas por lead.
const prontas = new Set()
// Códigos que JÁ tentamos e não deu (webhook sem direito de admin para
// `crm.status.add`, por exemplo). Sem isto, cada lead da live repetiria as duas
// chamadas para sempre — e a resposta ao navegador espera por elas
// (save-lead faz `await Promise.allSettled`). Uma tentativa por instância.
const falhadas = new Set()

/**
 * Devolve o código da origem, cadastrando-o no Bitrix se ainda não existir.
 *
 * @param chamar  helper do módulo que chama (base, metodo, params) → { ok, result }
 * @param base    URL do webhook do Bitrix
 * @param id      código da origem (ex.: 'LIVE_HW_TAILANDIA')
 * @param nome    rótulo que aparece no Bitrix (ex.: '[Tailândia] - Live Hotwebinar')
 */
export async function garantirFonte(chamar, base, id, nome) {
  const codigo = String(id || '').trim()
  if (!NOSSO_CODIGO.test(codigo)) return codigo || 'WEB'
  if (prontas.has(codigo) || falhadas.has(codigo)) return codigo

  const rotulo = String(nome || '').trim().slice(0, 100) || codigo

  const achou = await chamar(base, 'crm.status.list', {
    filter: { ENTITY_ID: 'SOURCE', STATUS_ID: codigo },
  })
  if (achou.ok && Array.isArray(achou.result) && achou.result.length) {
    prontas.add(codigo)
    return codigo
  }
  // Consulta falhou (rede/escopo): NÃO criamos às cegas — criar sem saber se já
  // existe é que dá erro de verdade. O card nasce como nascia antes.
  if (!achou.ok) {
    falhadas.add(codigo)
    console.error('[fonte-live] não conferiu a origem', JSON.stringify({ codigo, erro: achou.erro, descricao: achou.descricao }))
    return codigo
  }

  const novo = await chamar(base, 'crm.status.add', {
    fields: { ENTITY_ID: 'SOURCE', STATUS_ID: codigo, NAME: rotulo, SORT: 900 },
  })
  if (novo.ok) {
    prontas.add(codigo)
    console.log('[fonte-live] origem criada no Bitrix', JSON.stringify({ codigo, nome: rotulo }))
  } else {
    falhadas.add(codigo)
    console.error('[fonte-live] não criou a origem', JSON.stringify({ codigo, erro: novo.erro, descricao: novo.descricao }))
  }
  return codigo
}
