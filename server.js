// Robô de atendimento WhatsApp — @_art_samboy_ (Hugo)
// Usa a API oficial do WhatsApp (Cloud API da Meta).
// NÃO usa QR code nem aplicativo não oficial: esses podem banir o número.
// Como funciona: a Meta manda cada mensagem que chega para este servidor
// (webhook) e ele responde sozinho seguindo o fluxo abaixo.

const express = require("express");
const app = express();
app.use(express.json());

const TOKEN = process.env.WHATSAPP_TOKEN; // token da Cloud API
const PHONE_ID = process.env.PHONE_NUMBER_ID; // ID do número no painel da Meta
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "samboy-123"; // você escolhe
const MEU_NUMERO = process.env.MEU_NUMERO || ""; // ex: 5511999999999 (Hugo, p/ avisar de novo orçamento)
const API = `https://graph.facebook.com/v21.0/${PHONE_ID}/messages`;

// Memória simples da conversa de cada cliente (some ao reiniciar o servidor)
const conversas = new Map();

async function enviar(para, texto) {
  const res = await fetch(API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: para,
      type: "text",
      text: { body: texto },
    }),
  });
  const corpo = await res.text();
  console.log(`Envio para ${para}: status ${res.status} ${corpo.slice(0, 300)}`);
}

async function avisarHugo(texto) {
  if (MEU_NUMERO) await enviar(MEU_NUMERO, texto);
}

const SAUDACAO = `Opa, valeu por chamar! 🖤 Aqui é o atendimento do Hugo, tatuador em Itaquaquecetuba/SP — só preto e branco.

O que você quer?
1 - Orçamento de tatuagem
2 - Agendar um horário
3 - Cuidados depois da tatuagem

É só responder com o número.`;

const PERGUNTAS_ORCAMENTO = [
  "Pra eu fazer seu orçamento, me manda o desenho ou uma foto de referência 📷",
  "Qual o tamanho, mais ou menos quantos cm?",
  "Em qual lugar do corpo?",
  "É lettering, blackwork ou outro estilo? Me fala qual.",
];

async function responder(telefone, textoRecebido) {
  const msg = (textoRecebido || "").trim().toLowerCase();
  const estado = conversas.get(telefone) || { etapa: "inicio", respostas: [] };

  // Cliente mandou foto durante o orçamento: agradece e segue a próxima pergunta
  if (estado.etapa === "orcamento" && !msg) {
    // (fotos chegam como outro tipo de mensagem; tratadas em onMensagem)
  }

  if (estado.etapa === "inicio") {
    if (msg === "1" || msg.includes("orçamento") || msg.includes("orcamento") || msg.includes("preço") || msg.includes("preco") || msg.includes("valor") || msg.includes("quanto")) {
      estado.etapa = "orcamento";
      estado.passo = 0;
      estado.respostas = [];
      conversas.set(telefone, estado);
      return enviar(telefone, PERGUNTAS_ORCAMENTO[0]);
    }
    if (msg === "2" || msg.includes("agendar") || msg.includes("horário") || msg.includes("horario") || msg.includes("marcar")) {
      estado.etapa = "agendamento";
      conversas.set(telefone, estado);
      return enviar(telefone, "Boa! Me fala qual dia fica bom pra você e se prefere de manhã ou à tarde, que eu confirmo com o Hugo e já te retorno. 📅");
    }
    if (msg === "3" || msg.includes("cuidado") || msg.includes("cicatriza") || msg.includes("pomada") || msg.includes("bepantriz") || msg.includes("nebacetin")) {
      return enviar(telefone, `Depois da tattoo, passa Bepantriz Tattoo, que é dexpantenol: repara, protege e hidrata a pele. 🖤\n\nNão usa Nebacetin não, que ela é antibiótico e pode atrapalhar a cicatrização. Só usa ela se tiver sinal de infecção, e aí fala com um médico ou farmacêutico.\n\nQualquer coisa, chama aqui!`);
    }
    return enviar(telefone, SAUDACAO);
  }

  if (estado.etapa === "orcamento") {
    estado.respostas.push(textoRecebido);
    estado.passo += 1;
    if (estado.passo < PERGUNTAS_ORCAMENTO.length) {
      conversas.set(telefone, estado);
      return enviar(telefone, PERGUNTAS_ORCAMENTO[estado.passo]);
    }
    // Fim das perguntas: resume, avisa o Hugo e encerra
    const [ref, tamanho, lugar, estilo] = estado.respostas;
    conversas.delete(telefone);
    await enviar(
      telefone,
      `Fechado! Anotei aqui:\n• Referência: ${ref}\n• Tamanho: ${tamanho}\n• Lugar: ${lugar}\n• Estilo: ${estilo}\n\nO Hugo já vai te passar o valor e os horários. Valeu! 🖤`
    );
    return avisarHugo(
      `📩 Novo orçamento no WhatsApp!\nCliente: ${telefone}\n• Referência: ${ref}\n• Tamanho: ${tamanho}\n• Lugar: ${lugar}\n• Estilo: ${estilo}`
    );
  }

  if (estado.etapa === "agendamento") {
    conversas.delete(telefone);
    await enviar(telefone, "Anotado! O Hugo confirma o horário e te responde aqui mesmo. Valeu! 🖤");
    return avisarHugo(`📅 Cliente quer agendar: ${telefone}\nResposta dele: ${textoRecebido}`);
  }

  conversas.delete(telefone);
  return enviar(telefone, SAUDACAO);
}

// Verificação do webhook (a Meta chama isso quando você configura)
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === VERIFY_TOKEN) return res.status(200).send(challenge);
  return res.sendStatus(403);
});

// Recebe as mensagens
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // responde rápido pra Meta não reenviar
  try {
    const entrada = req.body.entry?.[0]?.changes?.[0]?.value;
    const mensagem = entrada?.messages?.[0];
    console.log("Webhook recebido:", JSON.stringify(req.body).slice(0, 500));
    if (!mensagem) return;
    if (mensagem.type === "text") {
      await responder(mensagem.from, mensagem.text.body);
    } else if (mensagem.type === "image") {
      // Foto de referência durante o orçamento conta como resposta
      const estado = conversas.get(mensagem.from);
      if (estado?.etapa === "orcamento") {
        await responder(mensagem.from, "[foto de referência enviada]");
      } else {
        await enviar(mensagem.from, "Recebi a foto! 📷 Me fala: é orçamento, agendamento ou cuidado pós-tattoo? Responde 1, 2 ou 3.");
      }
    } else {
      await responder(mensagem.from, "");
    }
  } catch (e) {
    console.error(e);
  }
});

const PORTA = process.env.PORT || 3000;
app.listen(PORTA, () => console.log(`Robô do Hugo rodando na porta ${PORTA}`));
