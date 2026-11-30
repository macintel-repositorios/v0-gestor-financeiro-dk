import { type NextRequest, NextResponse } from "next/server"
import { query } from "@/lib/db"

// Laudo técnico para seguradora, salvo por orçamento (rascunho editável e reimprimível)

export async function GET(_req: NextRequest, { params }: { params: Promise<{ numero: string }> }) {
  try {
    const { numero } = await params
    const rows: any = await query(
      `SELECT orcamento_numero, DATE_FORMAT(data_sinistro, '%Y-%m-%d') AS data_sinistro, relatorio,
              equipamentos_resumo, analise_tecnica, conclusao, equipamentos_json,
              DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%sZ') AS updated_at
         FROM laudos_tecnicos WHERE orcamento_numero = ? LIMIT 1`,
      [numero],
    )
    const l = rows[0]
    if (!l) return NextResponse.json({ success: true, data: null })
    let equipamentos = null
    try {
      equipamentos = l.equipamentos_json ? JSON.parse(l.equipamentos_json) : null
    } catch {}
    return NextResponse.json({ success: true, data: { ...l, equipamentos_json: undefined, equipamentos } })
  } catch (error: any) {
    console.error("Erro ao buscar laudo:", error)
    return NextResponse.json({ success: false, message: error.message }, { status: 500 })
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ numero: string }> }) {
  try {
    const { numero } = await params
    const b = await req.json()
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(b.data_sinistro || "")) ? b.data_sinistro : null
    await query(
      `INSERT INTO laudos_tecnicos
         (orcamento_numero, data_sinistro, relatorio, equipamentos_resumo, analise_tecnica, conclusao, equipamentos_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         data_sinistro = VALUES(data_sinistro), relatorio = VALUES(relatorio),
         equipamentos_resumo = VALUES(equipamentos_resumo), analise_tecnica = VALUES(analise_tecnica),
         conclusao = VALUES(conclusao), equipamentos_json = VALUES(equipamentos_json)`,
      [
        numero,
        data,
        b.relatorio ?? null,
        b.equipamentos_resumo ?? null,
        b.analise_tecnica ?? null,
        b.conclusao ?? null,
        Array.isArray(b.equipamentos) ? JSON.stringify(b.equipamentos) : null,
      ],
    )
    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error("Erro ao salvar laudo:", error)
    return NextResponse.json({ success: false, message: error.message }, { status: 500 })
  }
}
