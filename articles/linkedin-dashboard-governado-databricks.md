# Seu dashboard mostra o número certo para a pessoa certa?

Dashboard bonito mostra o número. Dashboard **governado** garante que cada pessoa só veja o que pode ver, mesmo que alguém abra a consulta em outra ferramenta.

Na SES trabalho com dados de saúde, onde isso pesa: uma contagem pequena demais pode reidentificar alguém, e um analista regional não deveria ver o estado inteiro. Montei um passo a passo no Databricks, com o Unity Catalog governando na fonte.

**As três camadas**
🔹 **Objeto (OLS):** `GRANT` a grupos, só na camada gold.
🔹 **Linha (RLS):** uma função de filtro + uma tabela de acesso (quem vê qual DRS).
🔹 **Coluna (CLS):** uma máscara, como a supressão de contagens abaixo de 5.

**O erro mais comum:** o app consulta como o service principal dele, e aí o filtro enxerga o app, não a pessoa. Para o RLS valer, a consulta precisa rodar **em nome do usuário**. Eu só publico depois de entrar com dois usuários de regiões diferentes e comparar os resultados.

**Os gráficos:** desenhados com D3 dentro do React. O dado já chega filtrado, então o gráfico nunca vê o que não deveria.

**E o custo?** Comparei um workspace Premium do Power BI com 30 desenvolvedores contra um app no Databricks:

• Power BI (capacidade F64 reservada + 30 licenças Pro): cerca de **US$ 5,4 mil/mês (R$ 31 mil, com o dólar a R$ 5,80)**. O ponto forte: leitores sem licença, custo quase plano por leitor.
• Databricks (app + SQL serverless, com as minhas premissas): cerca de **US$ 870/mês (R$ 5 mil)**, pago por consumo, e sobe com leitores simultâneos.

Atenção: são preços de tabela em dólar divulgados por guias de mercado, que **não consegui confirmar nas páginas oficiais**, e o lado Databricks usa premissas minhas. Por isso a calculadora do blog tem todos os campos editáveis: troque pelos valores do seu contrato. Também não é "um ou outro": o Power BI pode rodar sobre o SQL warehouse do Databricks, herdando as mesmas regras de segurança. E o Power BI entrega modelo semântico e autoatendimento prontos, enquanto o app exige quem programe e mantenha.

**Conclusão:** hoje, com essas premissas, um app com D3 mostrando as mesmas informações, com segurança, no Databricks custa menos do que o Power BI com Premium e 30 desenvolvedores. E a ideia é ensinar quem já é fera em Power BI e DAX a dar o próximo passo: o app em JavaScript com D3 ligado a **metric views** e **materialized views**. Quem arrasta campos para montar o visual já pensa em dimensão, medida e legenda; aqui a dimensão vira o eixo, a medida vira o valor, e o visual são poucas linhas de código. A medida passa a morar na metric view, e não em cada relatório.

👉 Passo a passo com dois widgets interativos (a mesma tabela vista por quatro perfis e a calculadora de custo): https://edneimendes.com.br/blog/dashboard-databricks-uc/

Qual camada você implementa primeiro na sua organização: objeto, linha ou coluna?

#Databricks #UnityCatalog #DataGovernance #PowerBI #D3js #DadosPublicos #Saude

---
**Notas de publicação (apagar antes de postar):** confirme os preços no site oficial antes de publicar; como artigo do LinkedIn, use o título acima; como post curto, corte a partir de "O erro mais comum".
