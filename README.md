# ODYSS NEXUS

Central de comando dos sócios da ODYSS (Daniel Santos e Paulo Leal).

## Publicar no GitHub Pages
1. Suba **todos os arquivos desta pasta** na raiz do repositório (o `index.html` precisa ficar na raiz).
2. Em **Settings → Pages**: Source = *Deploy from a branch*, Branch = `main`, pasta `/ (root)`. Salve.
3. Em 1–2 minutos o site abre em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

## Ligar o banco de dados (Firebase)
Enquanto `js/config.js` estiver com `apiKey` vazio, cada navegador guarda os próprios dados (os sócios não se veem).
1. Cole a configuração do app Web do Firebase em `js/config.js`.
2. No Firebase, em **Authentication → Settings → Authorized domains**, adicione `SEU-USUARIO.github.io`.
3. Publique as regras de segurança do Firestore e do Storage (arquivos `firestore.rules` e `storage.rules` do pacote completo).
