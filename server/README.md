# server/ — API do Crenteball

ASP.NET Core 10 e PostgreSQL. Guarda contas e uma cópia dos saves na nuvem.

O jogo **não depende** dela: continua funcionando offline, com o save no aparelho. As regras do
jogo também não moram aqui. O motor é o de `src/engine`, em TypeScript, e para o servidor o save é
um documento fechado: ele confere o envelope (`schemaVersion`, `savedAt`, `state`), o tamanho e a
revisão, e devolve os mesmos bytes que recebeu.

## Camadas

```
src/Crenteball.Domain          regras: conta, sessão, envelope, revisão do save
src/Crenteball.Application     um caso de uso por classe, e as portas de que ele precisa
src/Crenteball.Infrastructure  EF Core, hash de senha, tokens
src/Crenteball.Api             HTTP
```

A dependência só aponta para dentro.

## Rodar

Precisa do .NET SDK 10 e do Docker.

```bash
docker compose -f compose.dev.yaml up -d --wait   # banco local, porta 5442
dotnet run --project src/Crenteball.Api           # http://localhost:5187
dotnet test                                       # sobe um PostgreSQL descartável
```

## Rotas

| Rota                              | O que faz                                                |
| --------------------------------- | -------------------------------------------------------- |
| `POST /accounts`                  | Cria a conta e já devolve uma sessão                     |
| `POST /sessions`                  | Entra                                                    |
| `DELETE /sessions/current`        | Sai                                                      |
| `POST /accounts/current/deletion` | Apaga a conta e os saves; pede a senha de novo           |
| `GET /saves`                      | Lista os slots, sem o conteúdo                           |
| `GET /saves/{slot}`               | Baixa o save; a revisão vem no `ETag`                    |
| `PUT /saves/{slot}`               | Envia o save                                             |
| `DELETE /saves/{slot}`            | Apaga o save                                             |
| `GET /health`                     | Saúde da API e do banco                                  |

Escrever ou apagar um save exige dizer em que revisão a mudança se baseia: `If-None-Match: *` para
criar, `If-Match: "3"` para substituir. Se a nuvem tiver algo mais novo, a resposta é `412` com o
resumo do que está lá. É isso que impede um celular desatualizado de apagar uma temporada jogada no
computador.

Erros trazem um `code` estável (`save.conflict`). O texto que o jogador lê fica no i18n do jogo.

## Antes de ir para produção

- `ConnectionStrings__Crenteball` e `Cors__Origins__0` vêm do ambiente, nunca do repositório.
- Atrás de um proxy é preciso configurar `ForwardedHeaders` com o endereço dele. Sem isso, o limite
  de tentativas de senha trata todos os jogadores como um só.
- Ainda não há recuperação de senha, porque ela depende de um serviço de e-mail.
