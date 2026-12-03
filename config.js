/* ============================================================
   ODYSS NEXUS — CONFIGURAÇÃO
   1) Cole aqui a config do seu projeto Firebase (Console > Configurações do projeto > Seus apps > Web).
   2) Ajuste nomes/usuários e e-mails dos sócios (os MESMOS e-mails das regras firestore.rules / storage.rules).
   Enquanto apiKey estiver vazio o app funciona em modo LOCAL (dados só neste navegador,
   sincronizados entre abas). Com o Firebase configurado, tudo sincroniza entre os dois sócios.
   ============================================================ */

export const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

export const BRAND = {
  company: "ODYSS",
  product: "NEXUS",
  tagline: "Neural Command Center",
  // A logo é a MESMA do site odyss.com.br: texto "ODYSS" em Chakra Petch, S com metade dourada,
  // "// FERRAMENTAS DIGITAIS" embaixo e glitch ciano/magenta. Feita em HTML+CSS (ver .logo em style.css).
  sub: "Ferramentas Digitais",
  icon: "assets/odyss-icon-512.png"
};

// Login é feito pelo NOME (ex.: "Daniel Santos") + senha. O primeiro nome sozinho também funciona. O e-mail é usado só por baixo dos panos pelo Firebase
// (crie no Console > Authentication um usuário com cada e-mail abaixo).
export const PARTNERS = {
  s1: { id: "s1", name: "Daniel Santos", username: "Daniel Santos", email: "daniel@odyss.com.br", color: "#00f3ff" },
  s2: { id: "s2", name: "Paulo Leal", username: "Paulo Leal", email: "paulo@odyss.com.br", color: "#bc13fe" }
};

// Minutos de inatividade até o Cofre de Acessos travar sozinho
export const VAULT_AUTOLOCK_MIN = 10;

export const LOCAL_MODE = !FIREBASE_CONFIG.apiKey;
