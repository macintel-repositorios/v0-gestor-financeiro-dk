"use client"

import { useState, useEffect, useRef } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ClienteCombobox, type Cliente } from "@/components/cliente-combobox"
import { PreviewParcelasDialog } from "./preview-parcelas-dialog"
import { toast } from "@/hooks/use-toast"
import { Plus, Calculator, Calendar, AlertTriangle } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"

interface ParcelaPreview {
  parcela: number
  numero_boleto: string
  valor: number
  vencimento: string
  status: string
  descricao?: string
  multa_percentual?: number
  juros_mes_percentual?: number
}

interface NovoBoletoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  notaFiscal?: any
  onSuccess: () => void
}

export function NovoBoletoDialog({ open, onOpenChange, notaFiscal, onSuccess }: NovoBoletoDialogProps) {
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [contratoInfo, setContratoInfo] = useState<{ dia_contrato?: number; tem_contrato?: boolean } | null>(null)
  const [numeroNota, setNumeroNota] = useState("")
  const [dataNota, setDataNota] = useState("")
  const [numeroNotaError, setNumeroNotaError] = useState("")
  const [valorTotal, setValorTotal] = useState("")
  const [primeiroVencimento, setPrimeiroVencimento] = useState("")
  const [numeroParcelas, setNumeroParcelas] = useState("1")
  const [intervalo, setIntervalo] = useState("30")
  const [formaPagamento, setFormaPagamento] = useState("boleto")
  const [observacoes, setObservacoes] = useState("")
  const [instrucaoLinha1, setInstrucaoLinha1] = useState("Pagamento ate o vencimento")
  const [instrucaoLinha2, setInstrucaoLinha2] = useState("Apos vencimento cobrar multa e juros")
  const [multaPercentual, setMultaPercentual] = useState("2.00")
  const [jurosMesPercentual, setJurosMesPercentual] = useState("2.00")
  const [desconto, setDesconto] = useState("0.00")
  const [loading, setLoading] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [parcelas, setParcelas] = useState<ParcelaPreview[]>([])
  const verificarNumeroTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined)
  const verificarVencimentoTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined)
  const [vencimentoAlerta, setVencimentoAlerta] = useState<{
    mensagem: string
    dataSugerida: string
    motivo: string
  } | null>(null)
  const [validandoVencimento, setValidandoVencimento] = useState(false)

  const [descricaoBoletoCustom, setDescricaoBoletoCustom] = useState("")

  const gerarDescricao = (numeroParcela?: number): string => {
    // Se tiver descricao customizada vinda da nota fiscal, usar ela
    if (descricaoBoletoCustom) return descricaoBoletoCustom

    if (!numeroNota.trim()) return ""

    const partes: string[] = ["NOTA FISCAL", numeroNota.trim()]

    if (dataNota) {
      const dataFormatada = new Date(dataNota + "T00:00:00").toLocaleDateString("pt-BR")
      partes.push(dataFormatada)
    }

    const parcAtual = numeroParcela || 1
    partes.push(`Parcelas ${parcAtual}/${numeroParcelas}`)

    return partes.join(" - ")
  }

  useEffect(() => {
    if (open) {
      const hoje = new Date()
      hoje.setDate(hoje.getDate() + 7)
      const dataInicial = hoje.toISOString().split("T")[0]
      setPrimeiroVencimento(dataInicial)
      // Validar a data inicial
      validarVencimento(dataInicial)

      // Pre-preencher dados da nota fiscal se disponivel
      if (notaFiscal) {
        // Valor
        if (notaFiscal.valor_total || notaFiscal.valor_servicos) {
          setValorTotal(String(notaFiscal.valor_total || notaFiscal.valor_servicos))
        }
        // Numero da nota - NFS-e ou NF-e
        if (notaFiscal.numero_nfse) {
          setNumeroNota(String(notaFiscal.numero_nfse))
        } else if (notaFiscal.numero_nfe) {
          setNumeroNota(String(notaFiscal.numero_nfe))
        } else if (notaFiscal.numero) {
          setNumeroNota(String(notaFiscal.numero))
        }
        // Data da nota - usar data_emissao, ou created_at como fallback
        const dataOrigem = notaFiscal.data_emissao || notaFiscal.created_at
        if (dataOrigem) {
          const dataParsed = new Date(dataOrigem).toISOString().split("T")[0]
          setDataNota(dataParsed)
        } else {
          setDataNota(new Date().toISOString().split("T")[0])
        }
        // Descricao do servico da nota
        if (notaFiscal.descricao_servico) {
          setDescricaoBoletoCustom(notaFiscal.descricao_servico)
        }
        // Pre-selecionar o cliente a partir dos dados da nota
        if (notaFiscal.cliente_id) {
          const clienteId = String(notaFiscal.cliente_id)
          fetch(`/api/clientes/${clienteId}`)
            .then((res) => res.json())
            .then((result) => {
              // A API retorna { success: true, data: {...} }
              const clienteData = result.data || result
              if (clienteData && clienteData.id) {
                const clienteNota: Cliente = {
                  id: String(clienteData.id),
                  codigo: clienteData.codigo,
                  nome: clienteData.nome,
                  cnpj: clienteData.cnpj,
                  cpf: clienteData.cpf,
                  email: clienteData.email,
                  telefone: clienteData.telefone,
                  endereco: clienteData.endereco,
                  bairro: clienteData.bairro,
                  cidade: clienteData.cidade,
                  estado: clienteData.estado,
                  cep: clienteData.cep,
                  tem_contrato: clienteData.tem_contrato,
                }
                setCliente(clienteNota)
                // Buscar info de contrato do cliente
                buscarInfoCliente(String(clienteData.id))
              }
            })
            .catch((err) => console.error("Erro ao buscar cliente da nota:", err))
        }
      } else {
        // Sem nota fiscal, usar data de hoje
        setDataNota(new Date().toISOString().split("T")[0])
      }
    }
  }, [open, notaFiscal])

  const buscarInfoCliente = async (clienteId: string) => {
    try {
      const clienteResponse = await fetch(`/api/clientes/${clienteId}`)
      if (clienteResponse.ok) {
        const clienteResult = await clienteResponse.json()
        const clienteData = clienteResult.data || clienteResult

        if (clienteData.tem_contrato && clienteData.dia_contrato) {
          setContratoInfo({
            tem_contrato: true,
            dia_contrato: clienteData.dia_contrato,
          })
        } else {

          const conservacaoResponse = await fetch(`/api/contratos-conservacao/cliente/${clienteId}`)

          if (conservacaoResponse.ok) {
            const conservacaoResult = await conservacaoResponse.json()

            if (conservacaoResult.success && conservacaoResult.data && conservacaoResult.data.dia_vencimento) {
              setContratoInfo({
                tem_contrato: true,
                dia_contrato: conservacaoResult.data.dia_vencimento,
              })
            } else {
              setContratoInfo({ tem_contrato: false })
            }
          } else {
            setContratoInfo({ tem_contrato: false })
          }
        }
      }
    } catch (error) {
      console.error("Erro ao buscar informações do cliente:", error)
      setContratoInfo(null)
    }
  }

  const validarVencimento = async (data: string) => {
    if (!data) {
      setVencimentoAlerta(null)
      return
    }

    setValidandoVencimento(true)
    try {
      const response = await fetch("/api/utils/validar-dia-util", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data }),
      })
      const result = await response.json()

      if (result.success) {
        if (!result.isDiaUtil) {
          setVencimentoAlerta({
            mensagem: result.mensagem,
            dataSugerida: result.dataSugerida,
            motivo: result.motivo,
          })
        } else {
          setVencimentoAlerta(null)
        }
      }
    } catch (error) {
      console.error("Erro ao validar vencimento:", error)
    } finally {
      setValidandoVencimento(false)
    }
  }

  const handleVencimentoChange = (value: string) => {
    setPrimeiroVencimento(value)
    setVencimentoAlerta(null)

    if (verificarVencimentoTimeoutRef.current) {
      clearTimeout(verificarVencimentoTimeoutRef.current)
    }

    if (value) {
      verificarVencimentoTimeoutRef.current = setTimeout(() => {
        validarVencimento(value)
      }, 300)
    }
  }

  const usarDataSugerida = () => {
    if (vencimentoAlerta?.dataSugerida) {
      setPrimeiroVencimento(vencimentoAlerta.dataSugerida)
      setVencimentoAlerta(null)
    }
  }

  const verificarNumeroExistente = async (numero: string): Promise<boolean> => {
    try {
      const response = await fetch(`/api/boletos/verificar-numero?numero=${encodeURIComponent(numero)}`)
      const result = await response.json()
      return result.existe
    } catch (error) {
      console.error("Erro ao verificar número:", error)
      return false
    }
  }

  const handleNumeroNotaChange = async (value: string) => {
    setNumeroNota(value)
    setNumeroNotaError("")

    if (verificarNumeroTimeoutRef.current) {
      clearTimeout(verificarNumeroTimeoutRef.current)
    }

    if (value.trim()) {
      verificarNumeroTimeoutRef.current = setTimeout(async () => {
        const existe = await verificarNumeroExistente(value.trim())
        if (existe) {
          setNumeroNotaError("Este número já existe. Escolha outro número.")
        }
      }, 500)
    }
  }

  const handleClienteChange = (clienteSelecionado: Cliente | null) => {
    setCliente(clienteSelecionado)
  }

  const calcularStatus = (dataVencimento: string): string => {
    const hoje = new Date()
    const vencimento = new Date(dataVencimento + "T00:00:00")

    hoje.setHours(0, 0, 0, 0)
    vencimento.setHours(0, 0, 0, 0)

    if (vencimento < hoje) {
      return "Vencido"
    }
    return "Pendente"
  }

  const calcularDatasVencimento = (dataInicial: string, intervaloDias: number, numeroParcelas: number): string[] => {
    const datas: string[] = []
    const dataBase = new Date(dataInicial + "T00:00:00")

    for (let i = 0; i < numeroParcelas; i++) {
      const novaData = new Date(dataBase)
      novaData.setDate(dataBase.getDate() + i * intervaloDias)
      datas.push(novaData.toISOString().split("T")[0])
    }

    return datas
  }

  const gerarPreview = () => {
    if (!cliente || !valorTotal || !primeiroVencimento || !numeroNota.trim()) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos obrigatórios",
        variant: "destructive",
      })
      return
    }

    if (numeroNotaError) {
      toast({
        title: "Erro",
        description: "Corrija o número da nota antes de continuar",
        variant: "destructive",
      })
      return
    }

    setLoading(true)

    const valor = Number.parseFloat(valorTotal.replace(",", "."))
    const numParcelas = Number.parseInt(numeroParcelas)
    const intervaloDias = Number.parseInt(intervalo)

    if (isNaN(valor) || valor <= 0) {
      toast({
        title: "Erro",
        description: "Valor deve ser um número positivo",
        variant: "destructive",
      })
      setLoading(false)
      return
    }

    verificarNumeroExistente(numeroNota.trim())
      .then((existe) => {
        if (existe) {
          setNumeroNotaError("Este número já existe. Escolha outro número.")
          toast({
            title: "Erro",
            description: "Este número já existe. Escolha outro número.",
            variant: "destructive",
          })
          setLoading(false)
          return
        }

        const datasVencimento = calcularDatasVencimento(primeiroVencimento, intervaloDias, numParcelas)

        const valorParcela = valor / numParcelas
        const valorUltimaParcela = valor - valorParcela * (numParcelas - 1)

        const parcelasPreview: ParcelaPreview[] = datasVencimento.map((data: string, index: number) => ({
          parcela: index + 1,
          numero_boleto: numParcelas > 1 ? `${numeroNota}-${String(index + 1).padStart(2, "0")}` : numeroNota,
          valor: index === numParcelas - 1 ? valorUltimaParcela : valorParcela,
          vencimento: data,
          status: calcularStatus(data),
          descricao: gerarDescricao(index + 1),
          multa_percentual: Number.parseFloat(multaPercentual),
          juros_mes_percentual: Number.parseFloat(jurosMesPercentual),
        }))

        setParcelas(parcelasPreview)
        setPreviewOpen(true)
        setLoading(false)
      })
      .catch((error) => {
        console.error("Erro ao gerar preview:", error)
        toast({
          title: "Erro",
          description: "Erro ao gerar preview das parcelas",
          variant: "destructive",
        })
        setLoading(false)
      })
  }

  const handleEmitirBoletos = async () => {
    if (!cliente) {
      toast({
        title: "Erro",
        description: "Cliente não selecionado",
        variant: "destructive",
      })
      return
    }

    try {
      setLoading(true)

      const response = await fetch("/api/boletos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nota_fiscal_id: notaFiscal?.id,
          cliente_id: cliente?.id,
          numero_nota: numeroNota,
          data_nota: dataNota,
          valor_total: Number.parseFloat(valorTotal.replace(",", ".")) || 0,
          primeiro_vencimento: primeiroVencimento,
          numero_parcelas: Number.parseInt(numeroParcelas),
          intervalo: Number.parseInt(intervalo),
          forma_pagamento: formaPagamento,
          observacoes,
          instrucao_linha1: instrucaoLinha1,
          instrucao_linha2: instrucaoLinha2,
          multa_percentual: Number.parseFloat(multaPercentual),
          juros_mes_percentual: Number.parseFloat(jurosMesPercentual),
          desconto: Number.parseFloat(desconto.replace(",", ".")),
        }),
      })

      const result = await response.json()

      if (result.success) {
        toast({
          title: "Sucesso",
          description: "Boletos emitidos com sucesso!",
        })
        onSuccess()
        resetForm()
        setPreviewOpen(false)
        onOpenChange(false)
      } else {
        toast({
          title: "Erro",
          description: result.message || "Erro ao emitir boletos",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao emitir boletos",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const resetForm = () => {
    setCliente(null)
    setContratoInfo(null)
    setNumeroNota("")
    setDataNota("")
    setNumeroNotaError("")
    setValorTotal("")
    setPrimeiroVencimento("")
    setNumeroParcelas("1")
    setIntervalo("30")
    setFormaPagamento("boleto")
    setObservacoes("")
    setInstrucaoLinha1("Pagamento ate o vencimento")
    setInstrucaoLinha2("Apos vencimento cobrar multa e juros")
    setParcelas([])
    setMultaPercentual("2.00")
    setJurosMesPercentual("2.00")
    setDesconto("0.00")
    setVencimentoAlerta(null)
    setDescricaoBoletoCustom("")
  }

  const handleClose = () => {
    resetForm()
    setPreviewOpen(false)
    onOpenChange(false)
  }

  useEffect(() => {
    return () => {
      if (verificarNumeroTimeoutRef.current) {
        clearTimeout(verificarNumeroTimeoutRef.current)
      }
      if (verificarVencimentoTimeoutRef.current) {
        clearTimeout(verificarVencimentoTimeoutRef.current)
      }
    }
  }, [])

  return (
    <Sheet open={open} onOpenChange={handleClose}>
      <SheetContent className="w-full sm:max-w-2xl h-full flex flex-col p-0 gap-0 overflow-hidden border-l border-border shadow-2xl bg-card text-foreground">
        <SheetHeader className="border-b border-border p-6 flex-shrink-0 bg-muted/30">
          <SheetTitle className="text-xl font-semibold text-foreground flex items-center gap-2">
            <div className="p-2 bg-muted rounded-lg text-foreground">
              <Plus className="h-5 w-5" />
            </div>
            Novo Boleto
          </SheetTitle>
          <SheetDescription className="text-muted-foreground text-sm">
            Preencha as informações para gerar o(s) boleto(s)
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto bg-card">
          <div className="p-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cliente" className="text-sm font-semibold text-foreground">
                Cliente *
              </Label>
              <ClienteCombobox
                value={cliente}
                onValueChange={handleClienteChange}
                placeholder="Selecione um cliente..."
              />
              <div className="flex items-center gap-4 flex-wrap">
                {cliente && (
                  <div className="text-sm text-muted-foreground">
                    Selecionado: <span className="font-medium text-foreground">{cliente.nome}</span>
                  </div>
                )}
                {contratoInfo?.tem_contrato && contratoInfo?.dia_contrato && (
                  <div className="flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 font-medium bg-blue-50 dark:bg-blue-950/40 px-2 py-1 rounded-md">
                    <Calendar className="h-4 w-4" />
                    Dia do Contrato: {contratoInfo.dia_contrato}
                  </div>
                )}
                {contratoInfo?.tem_contrato === false && (
                  <div className="text-sm text-amber-600 dark:text-amber-400 font-medium bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded-md">
                    Cliente sem contrato ativo
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="numero-nota" className="text-sm font-semibold text-foreground">
                  Número da Nota *
                </Label>
                <Input
                  id="numero-nota"
                  value={numeroNota}
                  onChange={(e) => handleNumeroNotaChange(e.target.value)}
                  placeholder="Digite o número da nota"
                  className={`border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20 ${
                    numeroNotaError ? "border-red-500 focus:border-red-500" : ""
                  }`}
                />
                {numeroNotaError && <p className="text-sm text-red-500 mt-1">{numeroNotaError}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="data-nota" className="text-sm font-semibold text-foreground">
                  Data da Nota *
                </Label>
                <Input
                  id="data-nota"
                  type="date"
                  value={dataNota}
                  onChange={(e) => setDataNota(e.target.value)}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="valor-total" className="text-sm font-semibold text-foreground">
                  Valor Total *
                </Label>
                <Input
                  id="valor-total"
                  type="number"
                  step="0.01"
                  value={valorTotal}
                  onChange={(e) => setValorTotal(e.target.value)}
                  placeholder="0,00"
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="primeiro-vencimento" className="text-sm font-semibold text-foreground">
                  Primeiro Vencimento *
                </Label>
                <Input
                  id="primeiro-vencimento"
                  type="date"
                  value={primeiroVencimento}
                  onChange={(e) => handleVencimentoChange(e.target.value)}
                  className={`border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20 ${
                    vencimentoAlerta ? "border-amber-500 focus:border-amber-500" : ""
                  }`}
                />
                {validandoVencimento && (
                  <p className="text-xs text-muted-foreground">Verificando data...</p>
                )}
              </div>
            </div>

            {vencimentoAlerta && (
              <Alert className="border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/20">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <AlertDescription className="text-amber-800 dark:text-amber-300">
                  <div className="flex flex-col gap-2">
                     <span>{vencimentoAlerta.mensagem}</span>
                     <Button
                       type="button"
                       variant="outline"
                       size="sm"
                       onClick={usarDataSugerida}
                       className="w-fit border-amber-300 dark:border-amber-800 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-200"
                     >
                       <Calendar className="h-4 w-4 mr-2" />
                       Usar data sugerida
                     </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="numero-parcelas" className="text-sm font-semibold text-foreground">
                  Número de Parcelas
                </Label>
                <Input
                  id="numero-parcelas"
                  type="number"
                  min="1"
                  value={numeroParcelas}
                  onChange={(e) => setNumeroParcelas(e.target.value)}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="intervalo" className="text-sm font-semibold text-foreground">
                  Intervalo (dias)
                </Label>
                <Input
                  id="intervalo"
                  type="number"
                  min="1"
                  value={intervalo}
                  onChange={(e) => setIntervalo(e.target.value)}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="multa-percentual" className="text-sm font-semibold text-foreground">
                  Multa por Atraso (%)
                </Label>
                <Input
                  id="multa-percentual"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={multaPercentual}
                  onChange={(e) => setMultaPercentual(e.target.value)}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                  placeholder="2.00"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="juros-mes" className="text-sm font-semibold text-foreground">
                  Juros ao Mês (%)
                </Label>
                <Input
                  id="juros-mes"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={jurosMesPercentual}
                  onChange={(e) => setJurosMesPercentual(e.target.value)}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                  placeholder="2.00"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="desconto" className="text-sm font-semibold text-foreground">
                Desconto (%)
              </Label>
              <Input
                id="desconto"
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={desconto}
                onChange={(e) => setDesconto(e.target.value)}
                className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                placeholder="0.00"
              />
            </div>

            <div className="grid grid-cols-1 gap-4">
              <div className="space-y-2">
                <Label htmlFor="instrucao-linha1" className="text-sm font-semibold text-foreground">
                  Instrução Linha 1 (impresso no boleto)
                </Label>
                <Input
                  id="instrucao-linha1"
                  value={instrucaoLinha1}
                  onChange={(e) => setInstrucaoLinha1(e.target.value)}
                  maxLength={100}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                  placeholder="Ex: Pagamento ate o vencimento"
                />
                <p className="text-xs text-muted-foreground">{instrucaoLinha1.length}/100 caracteres</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="instrucao-linha2" className="text-sm font-semibold text-foreground">
                  Instrução Linha 2 (impresso no boleto)
                </Label>
                <Input
                  id="instrucao-linha2"
                  value={instrucaoLinha2}
                  onChange={(e) => setInstrucaoLinha2(e.target.value)}
                  maxLength={100}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                  placeholder="Ex: Apos vencimento cobrar multa e juros"
                />
                <p className="text-xs text-muted-foreground">{instrucaoLinha2.length}/100 caracteres</p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="forma-pagamento" className="text-sm font-semibold text-foreground">
                Forma de Pagamento
              </Label>
              <Select value={formaPagamento} onValueChange={setFormaPagamento}>
                <SelectTrigger className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="boleto">Boleto</SelectItem>
                  <SelectItem value="pix">PIX</SelectItem>
                  <SelectItem value="transferencia">Transferência</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(numeroNota.trim() || descricaoBoletoCustom) && (
              <div className="space-y-2">
                <Label htmlFor="descricao-produto" className="text-sm font-semibold text-foreground">
                  Descrição do Boleto
                </Label>
                <Textarea
                  id="descricao-produto"
                  value={descricaoBoletoCustom || gerarDescricao()}
                  onChange={(e) => setDescricaoBoletoCustom(e.target.value)}
                  rows={3}
                  className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
                />
                <p className="text-xs text-muted-foreground">
                  {descricaoBoletoCustom
                    ? "Descricao preenchida a partir da nota fiscal (editavel)"
                    : "Esta descricao sera enviada automaticamente ao Banco Inter"}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="observacoes" className="text-sm font-semibold text-foreground">
                Observações
              </Label>
              <Textarea
                id="observacoes"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Observações adicionais..."
                rows={3}
                className="border-border bg-background text-foreground focus:border-indigo-500 focus:ring-indigo-500/20"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 p-6 border-t border-border bg-muted/30 flex-shrink-0">
          <Button variant="outline" onClick={handleClose} className="border-border hover:bg-muted bg-card text-foreground">
            Cancelar
          </Button>
          <Button
            onClick={gerarPreview}
            disabled={
              loading || !cliente || !valorTotal || !primeiroVencimento || !numeroNota.trim() || !!numeroNotaError || !!vencimentoAlerta
            }
            className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all duration-200"
          >
            {loading ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                Carregando...
              </>
            ) : (
              <>
                <Calculator className="h-4 w-4 mr-2" />
                Visualizar Parcelas
              </>
            )}
          </Button>
        </div>
      </SheetContent>

      <PreviewParcelasDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        parcelas={parcelas}
        cliente={cliente}
        numeroNota={numeroNota}
        valorTotal={Number.parseFloat(valorTotal.replace(",", ".")) || 0}
        formaPagamento={formaPagamento}
        multaPercentual={Number.parseFloat(multaPercentual)}
        jurosMesPercentual={Number.parseFloat(jurosMesPercentual)}
        desconto={Number.parseFloat(desconto.replace(",", "."))}
        onEmitir={handleEmitirBoletos}
        onVoltar={() => setPreviewOpen(false)}
        loading={loading}
      />
    </Sheet>
  )
}

export { NovoBoletoDialog as NovoBoletoDiaolog }
