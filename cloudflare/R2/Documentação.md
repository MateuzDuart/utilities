# R2 Upload SDK - Documentação

## Visão Geral

Esta arquitetura foi criada para permitir uploads diretos para o Cloudflare R2 sem que os arquivos passem pelo servidor da aplicação.

### Benefícios

* Upload direto para o R2
* Sem consumo de memória do backend
* Suporte a arquivos grandes via Multipart Upload
* Reutilizável entre projetos
* Endpoints específicos por domínio (avatar, produtos, vídeos, etc.)
* Frontend decide automaticamente entre Single Upload e Multipart Upload

---

# Arquitetura

```text
Frontend
    ↓
R2Client.upload()
    ↓
Endpoint específico do projeto
    ↓
AvatarController
ProductController
VideoController
...
    ↓
R2Service
    ↓
Cloudflare R2
```

---

# Componentes

## R2Service

Responsável apenas pela comunicação com o Cloudflare R2.

Funções disponíveis:

```ts
createUploadUrl()
createMultipartUpload()
completeMultipartUpload()
abortMultipartUpload()
getDownloadUrl()
deleteFile()
```

O R2Service não possui regras de negócio.

Ele apenas executa operações no R2.

---

## R2Controller

Responsável apenas por operações globais do Multipart Upload.

Rotas:

```http
POST /r2/complete
POST /r2/abort
```

Essas rotas são utilizadas internamente pelo R2Client.

---

## Controllers da Aplicação

Cada módulo cria seus próprios endpoints.

Exemplos:

```http
POST /users/avatar
POST /products/image
POST /videos
POST /documents
```

Esses endpoints:

* validam permissões
* validam tipos de arquivo
* geram a key do arquivo
* chamam o R2Service

---

# Fluxo Single Upload

## 1. Frontend

```ts
await r2.upload({
  endpoint: "/users/avatar",
  file,
});
```

---

## 2. Backend

Recebe:

```json
{
  "uploadType": "single",
  "fileName": "avatar.png",
  "contentType": "image/png",
  "fileSize": 150000
}
```

---

## 3. Controller

```ts
return await R2Service.createUploadUrl(
  key,
  contentType
);
```

---

## 4. Backend retorna

```json
{
  "key": "avatars/uuid-avatar.png",
  "url": "https://..."
}
```

---

## 5. Frontend

Executa:

```ts
fetch(url, {
  method: "PUT",
  body: file,
});
```

---

## Resultado

Arquivo enviado diretamente para o R2.

---

# Fluxo Multipart Upload

Arquivos maiores que:

```ts
100MB
```

---

## 1. Frontend

```ts
await r2.upload({
  endpoint: "/videos",
  file,
});
```

---

## 2. Backend

Recebe:

```json
{
  "uploadType": "multipart",
  "fileName": "video.mp4",
  "contentType": "video/mp4",
  "fileSize": 900000000
}
```

---

## 3. Controller

```ts
return await R2Service.createMultipartUpload(
  key,
  contentType,
  fileSize
);
```

---

## 4. Backend retorna

```json
{
  "key": "videos/video.mp4",
  "uploadId": "...",
  "partSize": 10485760,
  "totalParts": 90,
  "partUrls": [...]
}
```

---

## 5. Frontend

Envia todas as partes diretamente para o R2.

---

## 6. Frontend

Após concluir:

```http
POST /r2/complete
```

```json
{
  "key": "...",
  "uploadId": "...",
  "parts": [...]
}
```

---

## Resultado

Multipart finalizado e arquivo disponível no bucket.

---

# Criando um Endpoint de Avatar

## Controller

```ts
class AvatarController {
  async upload(req, res) {
    const {
      uploadType,
      fileName,
      contentType,
      fileSize,
    } = req.body;

    const key =
      `avatars/${crypto.randomUUID()}-${fileName}`;

    if (uploadType === "multipart") {
      return res.json(
        await R2Service.createMultipartUpload(
          key,
          contentType,
          fileSize
        )
      );
    }

    return res.json(
      await R2Service.createUploadUrl(
        key,
        contentType
      )
    );
  }
}
```

---

## Rota

```ts
router.post(
  "/users/avatar",
  AvatarController.upload
);
```

---

# Criando um Endpoint de Imagem de Produto

## Controller

```ts
class ProductController {
  async uploadImage(req, res) {
    const {
      uploadType,
      fileName,
      contentType,
      fileSize,
      productId,
    } = req.body;

    const key =
      `products/${productId}/${crypto.randomUUID()}-${fileName}`;

    if (uploadType === "multipart") {
      return res.json(
        await R2Service.createMultipartUpload(
          key,
          contentType,
          fileSize
        )
      );
    }

    return res.json(
      await R2Service.createUploadUrl(
        key,
        contentType
      )
    );
  }
}
```

---

## Rota

```ts
router.post(
  "/products/image",
  ProductController.uploadImage
);
```

---

# Utilizando o R2Client

## Instanciação

```ts
const r2 = new R2Client();
```

---

## Upload simples

```ts
await r2.upload({
  endpoint: "/users/avatar",
  file,
});
```

---

## Upload com dados extras

```ts
await r2.upload({
  endpoint: "/products/image",
  file,

  body: {
    productId: 15,
    title: "Tênis Nike",
  },
});
```

---

## Upload com progresso

```ts
await r2.upload({
  endpoint: "/videos",
  file,

  onProgress(progress) {
    console.log(progress);
  },
});
```

---

# Estrutura Recomendada

```text
src
│
├── r2
│   ├── R2Service.ts
│   ├── R2Controller.ts
│   └── routes.ts
│
├── users
│   ├── AvatarController.ts
│   └── routes.ts
│
├── products
│   ├── ProductController.ts
│   └── routes.ts
│
└── videos
    ├── VideoController.ts
    └── routes.ts
```

---

# Responsabilidades

## R2Service

Responsável por:

* gerar URLs assinadas
* iniciar multipart upload
* finalizar multipart upload
* abortar multipart upload
* gerar download URL
* deletar arquivos

---

## R2Controller

Responsável por:

* completar multipart upload
* abortar multipart upload

---

## Controllers da Aplicação

Responsáveis por:

* autenticação
* autorização
* validação
* criação de keys
* registro em banco
* regras de negócio

---

## R2Client

Responsável por:

* detectar tamanho do arquivo
* escolher single ou multipart upload
* enviar partes
* finalizar multipart upload
* reportar progresso

---

# Resultado Final

Cada projeto possui seus próprios endpoints:

```http
POST /users/avatar
POST /products/image
POST /videos
POST /documents
```

Enquanto toda a lógica de upload permanece centralizada e reutilizável através do R2Service e do R2Client.
