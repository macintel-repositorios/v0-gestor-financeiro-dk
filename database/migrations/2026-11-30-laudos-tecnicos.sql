-- Laudo técnico para seguradora: salvo por orçamento (reabrir, editar e imprimir depois)
CREATE TABLE IF NOT EXISTS laudos_tecnicos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orcamento_numero VARCHAR(20) NOT NULL,
  data_sinistro DATE NULL,
  relatorio TEXT NULL,
  equipamentos_resumo TEXT NULL,      -- texto livre: uma linha por equipamento danificado
  analise_tecnica TEXT NULL,
  conclusao TEXT NULL,
  equipamentos_json LONGTEXT NULL,    -- tabela detalhada (qtd/descrição/selecionado)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_laudo_orcamento (orcamento_numero)
);
