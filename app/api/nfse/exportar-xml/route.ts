import { type NextRequest, NextResponse } from "next/server"
import { query } from "@/lib/db"
import { gerarXmlConsultaNfeNumero } from "@/lib/nfse/xml-builder"
import { consultarNfse } from "@/lib/nfse/soap-client"
import { assinarXmlNfse, extrairCertKeyDoPfx } from "@/lib/nfse/xml-signer"

/**
 * XML oficial de cada NFS-e (um arquivo por nota), como na exportação da NF-e.
 * - Nacional: XML da NFS-e autorizada pela Sefin (guardado em xml_retorno).
 * - Municipal (Nota Fiscal Paulistana): o sistema só guardou o retorno do envio do lote;
 *   o XML completo da nota é obtido na prefeitura (ConsultaNFe por número, pedido assinado).
 *   Se a consulta falhar, devolve o retorno guardado.
 * O cliente envia poucos IDs por chamada (consultas à prefeitura levam ~1 s cada).
 */
export async function POST(req: NextRequest) {
  try {
    const { ids } = await req.json()
    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ success: false, message: "IDs das NFS-e não informados" }, { status: 400 })
    }
    const lista = ids.slice(0, 20).map(Number).filter(Boolean)
    const notas: any = await query(
      `SELECT id, numero_nfse, padrao_emissao, chave_acesso, xml_retorno
         FROM notas_fiscais WHERE id IN (${lista.map(() => "?").join(",")})`,
      lista,
    )

    let cfg: any = null
    let cred: { certPem: string; keyPem: string } | null = null
    const credenciaisSP = async () => {
      if (cfg) return
      const rows: any = await query(
        "SELECT cnpj, inscricao_municipal, ambiente, certificado_base64, certificado_senha FROM nfse_config WHERE ativo = 1 LIMIT 1",
      )
      cfg = rows[0]
      cred = extrairCertKeyDoPfx(cfg.certificado_base64, cfg.certificado_senha)
    }

    const resultado: { id: number; numero: string; nomeArquivo: string; xml: string; origem: string }[] = []
    for (const n of notas) {
      const numero = String(n.numero_nfse || "").replace(/[^0-9A-Za-z-]/g, "")
      if (n.padrao_emissao === "nacional") {
        const xml = String(n.xml_retorno || "")
        if (xml.includes("<NFSe")) {
          resultado.push({
            id: n.id,
            numero,
            nomeArquivo: `NFSe${n.chave_acesso || numero}.xml`,
            xml: xml.startsWith("<?xml") ? xml : `<?xml version="1.0" encoding="UTF-8"?>${xml}`,
            origem: "sefin",
          })
        }
        continue
      }

      // Municipal: busca o XML oficial na prefeitura
      let xmlNota: string | null = null
      try {
        await credenciaisSP()
        const pedido = assinarXmlNfse(gerarXmlConsultaNfeNumero(cfg.cnpj, cfg.inscricao_municipal, numero), cred!.certPem, cred!.keyPem)
        const r = await consultarNfse(pedido, cfg.ambiente === 2 ? 2 : 1, cfg.certificado_base64, cfg.certificado_senha)
        const nfe = (r.xml || "").match(/<NFe[\s>][\s\S]*?<\/NFe>/)?.[0]
        // Mantém a NFe exatamente como a prefeitura devolveu (com a Assinatura dela)
        if (nfe) xmlNota = `<?xml version="1.0" encoding="UTF-8"?>${nfe}`
      } catch (e) {
        console.error("Consulta NFS-e SP para exportação falhou:", numero, e)
      }
      const fallback = String(n.xml_retorno || "").replace(/^<RetornoXML>|<\/RetornoXML>$/g, "")
      if (xmlNota || fallback) {
        resultado.push({
          id: n.id,
          numero,
          nomeArquivo: `NFSe_SP_${numero.padStart(8, "0")}${xmlNota ? "" : "_retorno"}.xml`,
          xml: xmlNota || fallback,
          origem: xmlNota ? "prefeitura" : "retorno_guardado",
        })
      }
    }

    return NextResponse.json({ success: true, data: resultado })
  } catch (error: any) {
    console.error("Erro ao exportar XML das NFS-e:", error)
    return NextResponse.json({ success: false, message: error.message }, { status: 500 })
  }
}
