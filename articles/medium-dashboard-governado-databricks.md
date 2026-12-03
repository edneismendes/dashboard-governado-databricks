# Dashboard governado no Databricks: do Unity Catalog ao app, com RLS, CLS e a conta contra o Power BI

*Subtítulo: como garantir que cada pessoa veja só o que pode ver, desenhar os gráficos com D3 e quanto isso custa perto de um workspace Premium com 30 desenvolvedores.*

> Versão interativa, com dois widgets (a mesma tabela vista por quatro perfis e uma calculadora de custo): https://edneimendes.com.br/blog/dashboard-databricks-uc/

Dashboard bonito mostra o número. Dashboard **governado** garante que cada pessoa só veja o número que pode ver, mesmo que alguém abra a consulta em outra ferramenta.

Trabalho com dados de saúde pública, onde essa diferença não é detalhe: uma contagem pequena demais pode reidentificar uma pessoa, e um analista regional não deveria enxergar o estado inteiro. Neste texto eu mostro o caminho que uso no Databricks, e no fim faço a conta de custo contra um workspace Premium do Power BI com 30 desenvolvedores.

## Três camadas, uma ideia: governar na fonte

Usei as siglas assim: **RLS** é segurança por linha, **CLS** é segurança por coluna e **OLS** é segurança por objeto.

No Power BI a segurança mora no modelo semântico. No Databricks ela mora no **Unity Catalog**, junto do dado. Qualquer consumidor (um app, um notebook, o Genie ou o próprio Power BI ligado ao SQL warehouse) recebe a mesma resposta filtrada. A regra é escrita uma vez.

## Passo 1: objeto (OLS). Dê só o necessário, a grupos

```sql
CREATE CATALOG IF NOT EXISTS gov;
CREATE SCHEMA  IF NOT EXISTS gov.saude;       -- gold: o que o app lê
CREATE SCHEMA  IF NOT EXISTS gov.seguranca;   -- funções e tabela de acesso

GRANT USE CATALOG ON CATALOG gov TO `analistas_drs`, `saude_estado`;
GRANT USE SCHEMA  ON SCHEMA  gov.saude TO `analistas_drs`, `saude_estado`;
GRANT SELECT ON TABLE gov.saude.casos_dengue_municipio TO `analistas_drs`, `saude_estado`;
```

Permissão em grupos, nunca em pessoas. Quem não tem `SELECT` não enxerga nem a existência da tabela. O schema `gov.seguranca` não recebe grant para os analistas: eles não leem a tabela de acesso.

## Passo 2: linha (RLS). Uma função e uma tabela de acesso

```sql
CREATE TABLE gov.seguranca.acesso_drs (grupo STRING, drs_id INT);

CREATE OR REPLACE FUNCTION gov.seguranca.filtro_drs(p_drs INT)
RETURN is_account_group_member('saude_estado')
    OR EXISTS (SELECT 1 FROM gov.seguranca.acesso_drs a
               WHERE is_account_group_member(a.grupo) AND a.drs_id = p_drs);

ALTER TABLE gov.saude.casos_dengue_municipio
  SET ROW FILTER gov.seguranca.filtro_drs ON (drs_id);
```

A função devolve `TRUE` para as linhas que a pessoa pode ver, e o Unity Catalog a aplica em toda leitura. A tabela de acesso é a fonte de verdade: pequena, versionada e auditável.

## Passo 3: coluna (CLS). Uma máscara

```sql
CREATE OR REPLACE FUNCTION gov.seguranca.mascara_casos(casos INT)
RETURNS INT
RETURN CASE WHEN is_account_group_member('saude_estado') OR casos >= 5 THEN casos END;

ALTER TABLE gov.saude.casos_dengue_municipio
  ALTER COLUMN casos SET MASK gov.seguranca.mascara_casos;
```

Em saúde, o clássico é a supressão de células pequenas: contagens abaixo de 5 viram `NULL` para quem não é do grupo estadual. Para CPF ou CNS, use `sha2` ou só os últimos dígitos.

**Uma armadilha real:** filtros e máscaras são aplicados pelo mecanismo serverless. Em cluster de acesso dedicado a leitura pode falhar, e uma máscara "órfã" (função apagada, coluna ainda marcada) quebra a leitura da tabela inteira. Teste em SQL warehouse e confira o `DESCRIBE EXTENDED`.

## Passo 4: o app tem que consultar em nome do usuário

É aqui que mais gente erra. Por padrão, o app consulta como o seu *service principal*. O filtro enxerga o service principal, não a pessoa, e todo mundo vê o mesmo recorte. Para o RLS valer, o app precisa consultar **em nome do usuário** (on-behalf-of), com o token que a plataforma encaminha no cabeçalho `x-forwarded-access-token`.

```bash
databricks apps manifest --profile <PROFILE>
databricks apps init --name painel-dengue --features analytics \
  --set analytics.sql-warehouse.id=<WAREHOUSE_ID> --profile <PROFILE>
npm run typegen
databricks apps validate --profile <PROFILE>
```

Como ligar o OBO depende da versão do CLI e do AppKit: leia a saída do `manifest` e **prove o efeito** entrando com dois usuários de DRS diferentes antes de publicar.

## Passo 5: desenhe com D3

O AppKit traz gráficos prontos, mas para um gráfico próprio o [D3](https://github.com/d3/d3) encaixa bem: o React cuida do ciclo de vida e o D3 desenha no `<svg>`. O dado já chega filtrado pelo Unity Catalog, então o D3 nunca vê o que não foi devolvido.

```tsx
const { data } = useAnalyticsQuery('casos_por_drs', {});
useEffect(() => {
  if (!data || !ref.current) return;
  const svg = d3.select(ref.current); svg.selectAll('*').remove();
  const x = d3.scaleLinear([0, d3.max(data, d => +d.casos)!], [90, 380]);
  const y = d3.scaleBand(data.map(d => String(d.drs_id)), [10, 280]).padding(0.3);
  svg.selectAll('rect').data(data).join('rect')
    .attr('x', 90).attr('y', d => y(String(d.drs_id))!)
    .attr('width', d => x(+d.casos) - 90).attr('height', y.bandwidth());
}, [data]);
```

Um estado que o app precisa tratar: "você não tem acesso a nenhuma linha". É o resultado correto do RLS, não um erro.

## Passo 6: audite

```sql
SELECT event_time, user_identity.email, action_name
FROM system.access.audit
WHERE service_name = 'unityCatalog'
  AND request_params.full_name_arg = 'gov.saude.casos_dengue_municipio'
ORDER BY event_time DESC LIMIT 100;
```

Governança sem prova é intenção. Teste com contas reais de cada grupo e deixe a auditoria dizer quem leu o quê.

## E o custo? Power BI Premium com 30 desenvolvedores contra Databricks

Duas ressalvas antes dos números. Os preços abaixo são **preços de tabela em dólar** divulgados por guias de mercado em 2026; **não consegui confirmá-los nas páginas oficiais**, então confira no site e no seu contrato (órgãos públicos costumam ter condições próprias). E o lado Databricks usa **premissas minhas**, que você pode trocar na calculadora do blog.

**Power BI**, com um workspace em capacidade Premium (hoje comprada como Fabric F64, o equivalente do antigo P1) e 30 licenças Pro para quem desenvolve:

Conversão com o dólar fixo em **R$ 5,80**, sem impostos nem IOF.

| Item | US$/mês | R$/mês |
|---|---|---|
| Capacidade F64, reservada por 1 ano | ~5.003 | ~29.017 |
| 30 licenças Pro (US$ 14 = R$ 81,20 cada) | 420 | 2.436 |
| **Total (reservada)** | **~5.423** (~US$ 65 mil/ano) | **~31.453** (~R$ 377 mil/ano) |
| Total com F64 sob demanda (~US$ 8.410) | ~8.830 (~US$ 106 mil/ano) | ~51.214 (~R$ 615 mil/ano) |

A vantagem da capacidade F64 é que **os leitores não precisam de licença**: o custo é quase plano com o número de leitores. Comparações úteis: dar Pro para todos custa US$ 14 por pessoa, e passa a custar mais do que a capacidade reservada a partir de uns 357 leitores (além dos 30 desenvolvedores). Com Premium por usuário (US$ 24 para todos) o ponto de virada cai para uns 196 leitores.

**Databricks** não tem licença por pessoa: paga-se por consumo. Com as minhas premissas (SQL serverless a US$ 0,70 por DBU, um warehouse de 4 DBU/hora ligado 10 horas por dia útil, e o app ligado o mês todo a 0,5 DBU/hora), a conta fica em torno de **US$ 870 por mês, ou R$ 5.058** (~US$ 10 mil/ano, ~R$ 61 mil). Esse número muda com a nuvem, a região, o plano e o desconto do contrato, e **sobe com leitores simultâneos**, porque o warehouse escala.

### O que a conta não diz

- Armazenamento e rede da nuvem, e o time que constrói os pipelines, não estão na soma.
- São produtos diferentes. O Power BI entrega modelo semântico, DAX e autoatendimento prontos. O app no Databricks entrega código sob medida e governança no dado, mas exige quem programe e mantenha.
- Não é "um ou outro": é comum usar o Power BI **sobre** o SQL warehouse do Databricks, herdando as mesmas regras do Unity Catalog.

## Para quem vem do Power BI: do arrastar campos ao código

Quem é fera em Power BI e DAX já sabe o essencial: uma **dimensão** no eixo, uma **medida** nos valores, às vezes um campo na legenda. O app com D3 funciona do mesmo jeito. O "poço de campos" vira uma consulta, e o "visual" vira poucas linhas de código.

| Power BI | Databricks + D3 |
|---|---|
| Modelo semântico | **Metric view** (`WITH METRICS`): dimensões e medidas definidas uma vez, no Unity Catalog |
| Medida em DAX | Medida da metric view, consultada com `MEASURE()` |
| Campo no Eixo | Dimensão no `SELECT ... GROUP BY ALL` e `d3.scaleBand` no código |
| Campo em Valores | `MEASURE()` no `SELECT` e `d3.scaleLinear` no código |
| Legenda | Um campo a mais no `SELECT`, `d3.group` e uma escala de cor |
| Segmentação | Parâmetros da consulta (`WHERE`) vindos de controles do React |
| Atualização agendada | **Materialized view**: o resumo pesado fica pronto |
| RLS por função DAX | Filtro de linha no Unity Catalog, valendo para qualquer consumidor |

A mesma medida nos dois mundos:

```sql
-- DAX
Incidência = DIVIDE ( SUM ( fato_dengue[casos] ), SUM ( fato_dengue[populacao] ) ) * 100000

-- Databricks: metric view
CREATE OR REPLACE VIEW gov.saude.mv_dengue
WITH METRICS LANGUAGE YAML AS $$
  version: 1.1
  source: gov.saude.casos_dengue_municipio
  dimensions:
    - name: DRS
      expr: drs_nome
  measures:
    - name: Casos
      expr: SUM(casos)
    - name: Incidência
      expr: SUM(casos) / SUM(populacao) * 100000
$$;
```

A consulta só escolhe campos, e o resultado chega ao D3 como um array de objetos cujas propriedades têm o nome dos campos:

```sql
SELECT `DRS` AS drs, MEASURE(`Casos`) AS casos
FROM gov.saude.mv_dengue
GROUP BY ALL ORDER BY casos DESC LIMIT 10
```

```js
// cada linha do resultado: { drs: 'Campinas', casos: 147235 }
const x = d3.scaleLinear([0, d3.max(data, d => d.casos)], [120, 500]);   // medida -> comprimento
const y = d3.scaleBand(data.map(d => d.drs), [10, 280]).padding(0.25);   // dimensão -> faixa
svg.selectAll('rect').data(data).join('rect')                              // um retângulo por linha
  .attr('x', 120).attr('y', d => y(d.drs))
  .attr('width', d => x(d.casos) - 120).attr('height', y.bandwidth());
```

Use a **metric view** quando quiser fatiar por várias dimensões com a mesma definição de medida (como no Power BI), e a **materialized view** quando o grão for fixo e a consulta pesada. As duas respeitam os filtros e as máscaras do Unity Catalog. No post do blog há um widget em que você troca dimensão, medida e legenda e vê a consulta, o código D3 e o gráfico mudarem juntos: https://edneimendes.com.br/blog/dashboard-databricks-uc/

## Conclusão

Hoje, com as premissas deste texto, usar um app com D3 mostrando as mesmas informações, e com segurança, no Databricks custa menos do que usar o Power BI com capacidade Premium e 30 licenças de desenvolvedor. E a segurança não fica atrás: linha, coluna e objeto são aplicadas no Unity Catalog, antes de o dado chegar ao gráfico.

A ideia aqui é ensinar vocês, que já são feras em Power BI, DAX e na lógica de arrastar campos para montar o visual, a dar o próximo passo: o app em JavaScript com D3, ligado a **metric views** e **materialized views**. Você já pensa em dimensão, medida e legenda. O que muda é onde a medida mora (na metric view, e não em cada relatório) e quem desenha (poucas linhas de código, no lugar de um visual pronto). Comece por um gráfico e compare com o seu relatório atual.

Ressalva honesta: a conta de custo usa premissas e não inclui o tempo de quem constrói e mantém o app. O Power BI continua excelente para autoatendimento; o caminho aqui vale quando você quer governança no dado, um visual sob medida e custo por consumo.

## Resumo

1. OLS: `GRANT` a grupos, só na camada gold.
2. RLS: função de filtro e tabela de acesso.
3. CLS: máscara de coluna, como a supressão de células pequenas.
4. O app consulta em nome do usuário, ou o filtro não vale para ninguém.
5. D3 desenha o que sobrou; auditoria e teste com contas reais provam a política.
6. No custo, o Premium é quase plano por leitor; o Databricks é por consumo. Refaça a conta com os seus preços.

*Versão interativa e galeria de 27 gráficos em D3: https://edneimendes.com.br/blog/dashboard-databricks-uc/ e https://edneimendes.com.br/graph-gallery/*

---
**Notas de publicação (apagar antes de postar):** tags sugeridas: Databricks, Unity Catalog, Data Governance, Power BI, D3js. Imagem de capa: print do Widget 1 (a tabela filtrada ao lado do gráfico). Confirme os preços no site oficial antes de publicar.
