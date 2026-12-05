# Wicakes - Sistema de Gestão Interna

O **Wicakes** é uma aplicação web criada para organizar o dia a dia de uma confeitaria ou produção de alimentos. Em vez de controlar estoque, custos e vendas em planilhas ou registros separados, o sistema reúne essas informações em um único lugar.

Com o Wicakes, a equipe pode acompanhar os ingredientes disponíveis, calcular o custo das receitas, formar os preços do cardápio, registrar pedidos e visualizar um resumo financeiro e comercial.

## Para que o sistema serve?

Imagine que uma empresa produz bolos, pizzas, salgados, bebidas ou sobremesas. Antes de vender um produto, ela precisa saber:

- quais ingredientes possui em estoque;
- quanto custou cada ingrediente;
- quanto custa produzir cada receita;
- por quanto o produto pode ser vendido;
- quais pedidos estão em produção;
- quanto foi vendido, recebido e lucrado.

O Wicakes ajuda a responder essas perguntas. Ele foi pensado como um sistema interno, ou seja, destinado ao uso da equipe da Wicakes, e não como uma loja pública de vendas.

## Principais funcionalidades

### Login e recuperação de senha

A aplicação possui uma área de acesso protegida.

- o usuário entra com e-mail e senha;
- o sistema verifica se o usuário está ativo e identifica seu perfil;
- contas podem ter acesso administrativo, de vendas ou de produção;
- existe a opção de solicitar um link por e-mail para redefinir a senha;
- usuários que não estiverem autenticados são enviados para a tela de login.

### Controle de estoque

O módulo de estoque registra os ingredientes e produtos utilizados pela empresa.

Entre as informações controladas estão:

- nome do produto ou insumo;
- unidade de medida, como gramas, mililitros ou unidades;
- quantidade atual;
- estoque mínimo;
- custo médio;
- último custo de compra;
- observações;
- situação ativa ou inativa.

Nele também é possível:

- cadastrar novos insumos e produtos de revenda;
- registrar compras e entradas de mercadoria;
- ajustar quantidades;
- registrar perdas;
- converter automaticamente quilogramas em gramas e litros em mililitros;
- ocultar produtos que não são mais utilizados;
- identificar itens próximos ou abaixo do estoque mínimo.

#### Insumo ou produto de revenda?

- **Insumo:** matéria-prima usada para produzir outro item, como farinha, leite ou chocolate.
- **Produto de revenda:** item comprado pronto e vendido sem alteração, como uma bebida.

### Receitas e ficha técnica

O módulo de receitas registra como cada produto é produzido.

Uma receita pode conter:

- nome e descrição;
- rendimento, como 8 fatias ou 1 bolo;
- unidade de rendimento;
- lista de ingredientes;
- quantidade utilizada de cada ingrediente.

Com base no custo médio dos insumos cadastrados no estoque, o sistema calcula:

- custo total da receita;
- custo de cada unidade produzida;
- preço sugerido de venda;
- uma simulação de preço com base em uma margem de lucro.

Isso evita que o preço de venda seja definido sem considerar quanto a produção realmente custa.

### Cardápio e precificação

O cardápio reúne os itens que podem ser vendidos.

Um item do cardápio pode ser:

- **produzido:** feito a partir de uma receita cadastrada;
- **revenda:** comprado pronto e associado a um produto do estoque.

Para cada item, o sistema pode calcular ou armazenar:

- custo;
- preço sugerido;
- preço de venda;
- lucro estimado;
- categoria;
- ordem de apresentação.

As categorias disponíveis incluem pizza, salgado, bebida, sobremesa e outros.

### Pedidos e vendas

O módulo de pedidos concentra o registro das vendas.

Um novo pedido pode conter:

- cliente, que pode ser selecionado ou cadastrado rapidamente;
- itens do cardápio e suas quantidades;
- modalidade de retirada ou entrega;
- endereço e distância da entrega;
- taxa de entrega;
- forma de pagamento;
- tipo de cartão, quando aplicável;
- taxa da máquina de cartão;
- observações;
- situação do pedido.

Os pedidos podem estar em uma destas situações:

- **Em produção**
- **Concluído**
- **Cancelado**

O sistema calcula o subtotal dos produtos, o valor final, o custo de produção e o lucro do pedido. Para entregas, a distância pode ser calculada automaticamente usando o endereço de destino e o ponto comercial, com consulta de mapas.

As formas de pagamento previstas incluem PIX, dinheiro, cartão e fiado.

### Cadastro de clientes

Os dados de clientes já podem ser utilizados em pedidos. O cadastro guarda informações como nome, telefone e endereço.

O módulo específico de cadastro e um relatório completo de clientes estão previstos para uma etapa futura da aplicação.

### Dashboard financeiro

O dashboard apresenta uma visão geral dos resultados da empresa em períodos escolhidos pelo usuário:

- hoje;
- últimos 7 dias;
- mês atual;
- todo o período.

Os indicadores podem mostrar:

- faturamento;
- lucro líquido;
- margem de lucro;
- ticket médio;
- quantidade de pedidos;
- valor dos produtos em estoque;
- itens em estoque crítico;
- formas de pagamento;
- pedidos por retirada ou entrega;
- itens mais vendidos;
- pedidos marcados como fiado;
- ranking dos principais clientes.

O dashboard considera apenas pedidos válidos em várias contas. Pedidos cancelados são excluídos dos cálculos apresentados.

## Como os módulos se conectam

Os módulos não funcionam de forma isolada:

1. Os produtos são cadastrados no estoque.
2. Os insumos são usados na montagem das receitas.
3. Cada receita calcula seu custo com base no estoque.
4. As receitas ou produtos de revenda são adicionados ao cardápio.
5. Os itens do cardápio são utilizados em pedidos.
6. Os pedidos alimentam os resultados apresentados no dashboard.

Essa cadeia ajuda a transformar dados operacionais em informações financeiras.

## Tecnologias utilizadas

Esta é uma aplicação web construída com:

- **Next.js 15:** estrutura principal da aplicação e das páginas;
- **React 19:** criação das telas e dos componentes interativos;
- **TypeScript:** linguagem que adiciona tipos e ajuda a prevenir erros;
- **Tailwind CSS e CSS:** estilos da interface;
- **Supabase:** autenticação, banco de dados e informações compartilhadas pela aplicação;
- **OpenStreetMap/Nominatim e OSRM:** localização de endereços e cálculo de distância de entrega.

### Linguagem mais simples

Pense no Next.js como o responsável pela estrutura das páginas. O React atualiza o conteúdo exibido na tela. O TypeScript descreve quais tipos de dados a aplicação espera receber. O Supabase funciona como o banco de dados e sistema de login. E o CSS cuida da aparência.

## Estrutura do projeto

```text
src/
├── app/
│   ├── login/              # Entrada no sistema e recuperação de senha
│   ├── redefinir-senha/    # Redefinição da senha
│   ├── estoque/            # Cadastro e movimentação de estoque
│   ├── receitas/           # Fichas técnicas
│   ├── cardapio/           # Produtos vendidos e precificação
│   ├── pedidos/            # Registro e acompanhamento de pedidos
│   ├── dashboard/          # Indicadores financeiros e comerciais
│   └── api/
│       └── delivery-distance/ # Cálculo da distância de entrega
├── components/
│   └── Navbar.tsx          # Barra de navegação
├── lib/
│   ├── types.ts            # Tipos usados pela aplicação
│   └── supabase/           # Conexão com o Supabase
└── middleware.ts           # Proteção das rotas autenticadas
```

## Pré-requisitos

Antes de executar o projeto, você precisa ter instalado:

- [Node.js](https://nodejs.org/) versão compatível com o Next.js;
- [npm](https://www.npmjs.com/) ou outro gerenciador de pacotes;
- um projeto configurado no [Supabase](https://supabase.com/).

## Configuração

### 1. Instale as dependências

No diretório do projeto, execute:

```bash
npm install
```

### 2. Configure o Supabase

Crie um arquivo `.env.local` na raiz do projeto e informe as variáveis públicas do seu projeto Supabase:

```env
NEXT_PUBLIC_SUPABASE_URL=sua_url_do_supabase
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_chave_publica_anonima
```

Essas informações permitem que a aplicação se conecte ao banco de dados e ao sistema de autenticação do Supabase.

> Não coloque chaves privadas ou credenciais administrativas em variáveis cujo nome começa com `NEXT_PUBLIC_`.

### 3. Prepare o banco de dados

O projeto espera que existam no Supabase as tabelas necessárias para:

- perfis de usuários;
- produtos e movimentações de estoque;
- receitas e ingredientes;
- itens do cardápio;
- clientes;
- pedidos e itens de pedidos;
- configurações gerais da empresa.

O projeto não inclui nesta documentação um arquivo SQL de criação das tabelas. Antes da execução completa, é necessário que o banco já tenha essa estrutura configurada.

## Executando a aplicação

Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

Depois, abra no navegador:

```text
http://localhost:3000
```

Para acessar as áreas internas, será necessário uma conta cadastrada no Supabase com perfil ativo.

## Comandos disponíveis

| Comando | Finalidade |
|---|---|
| `npm run dev` | Inicia a aplicação em modo de desenvolvimento |
| `npm run build` | Gera a versão de produção |
| `npm run start` | Executa a aplicação já construída |
| `npm run lint` | Verifica possíveis problemas no código |

## Segurança e acesso

Todas as rotas internas são protegidas pelo middleware da aplicação. Sem uma sessão válida, o usuário é direcionado para a página de login.

A aplicação também valida o perfil cadastrado no banco:

- usuários ativos podem acessar o sistema;
- usuários inativos são impedidos;
- perfis administrativos, de vendas e produção recebem redirecionamentos e opções de uso adequadas.

Em um ambiente real, as regras de acesso, chamadas ao banco de dados e alterações dos dados também devem ser protegidas pelas políticas de segurança do Supabase.

## Status atual do projeto

Funcionam nesta versão:

- autenticação e recuperação de senha;
- controle de estoque;
- receitas e ficha técnica;
- cardápio e precificação;
- pedidos e cálculo de entrega;
- cadastro rápido de clientes;
- dashboard financeiro e comercial.

Ainda não há um módulo dedicado à consulta ou relatório completo de clientes. Essa funcionalidade está prevista para evolução futura.
