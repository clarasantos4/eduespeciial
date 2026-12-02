let firebaseApi = null;
let usuarioAtual = null;
let perfilAtual = null;

const ANOS_ESCOLARES = [
  ["fundamental-1", "1º ano do Ensino Fundamental"],
  ["fundamental-2", "2º ano do Ensino Fundamental"],
  ["fundamental-3", "3º ano do Ensino Fundamental"],
  ["fundamental-4", "4º ano do Ensino Fundamental"],
  ["fundamental-5", "5º ano do Ensino Fundamental"],
  ["fundamental-6", "6º ano do Ensino Fundamental"],
  ["fundamental-7", "7º ano do Ensino Fundamental"],
  ["fundamental-8", "8º ano do Ensino Fundamental"],
  ["fundamental-9", "9º ano do Ensino Fundamental"],
  ["medio-1", "1º ano do Ensino Médio"],
  ["medio-2", "2º ano do Ensino Médio"],
  ["medio-3", "3º ano do Ensino Médio"]
];

function escaparHtml(texto) {
  return String(texto ?? "").replace(/[&<>'"]/g, caractere => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[caractere]);
}

function gerarOpcoesAnoEscolar(selecionado = "") {
  return `<option value="">Selecione seu ano escolar</option>` +
    ANOS_ESCOLARES.map(([valor, nome]) =>
      `<option value="${valor}"${valor === selecionado ? " selected" : ""}>${nome}</option>`
    ).join("");
}

function nomeAnoEscolar(valor) {
  return ANOS_ESCOLARES.find(([chave]) => chave === valor)?.[1] || "Não informado";
}

async function iniciarFirebase() {
  try {
    firebaseApi = await import("./firebase-database.js");
  } catch (erro) {
    console.error("Não foi possível carregar o Firebase:", erro);
    document.documentElement.dataset.firebaseErro = "config";
    return;
  }

  firebaseApi.observarUsuario(async usuario => {
    usuarioAtual = usuario;
    perfilAtual = usuario ? await firebaseApi.obterPerfil(usuario.uid) : null;
    if (usuario && perfilAtual) {
      sessionStorage.setItem(perfilAtual.tipo === "professor"
        ? "eduEspecialProfessorAutenticado"
        : "eduEspecialAlunoAtivo", perfilAtual.email);
      if (perfilAtual.tipo === "aluno") {
        localStorage.setItem("eduEspecialAlunos", JSON.stringify([{
          nome: perfilAtual.nome,
          email: perfilAtual.email,
          anoEscolar: perfilAtual.anoEscolar || "",
          dataNascimento: perfilAtual.dataNascimento || "",
          necessidade: perfilAtual.necessidadeApoio || ""
        }]));
      }
    }
    inicializarPagina();
  });
}

function configurarAcessibilidade() {
  const botaoTema = document.getElementById("tema");
  const temaEscuro = localStorage.getItem("temaEscuro") === "true";
  document.body.classList.toggle("escuro", temaEscuro);
  if (botaoTema) {
    botaoTema.textContent = temaEscuro ? "☀️" : "🌙";
    botaoTema.addEventListener("click", () => {
      const ativo = document.body.classList.toggle("escuro");
      localStorage.setItem("temaEscuro", ativo);
      botaoTema.textContent = ativo ? "☀️" : "🌙";
    });
  }

  let nivelFonte = Number(localStorage.getItem("nivelFonte") || "0");
  document.body.style.zoom = `${100 + nivelFonte * 10}%`;
  document.getElementById("aumentar")?.addEventListener("click", () => {
    nivelFonte = Math.min(3, nivelFonte + 1);
    localStorage.setItem("nivelFonte", nivelFonte);
    document.body.style.zoom = `${100 + nivelFonte * 10}%`;
  });
  document.getElementById("diminuir")?.addEventListener("click", () => {
    nivelFonte = Math.max(0, nivelFonte - 1);
    localStorage.setItem("nivelFonte", nivelFonte);
    document.body.style.zoom = `${100 + nivelFonte * 10}%`;
  });
}

async function configurarCadastro() {
  const seletorAno = document.getElementById("anoEscolar");
  if (seletorAno) seletorAno.innerHTML = gerarOpcoesAnoEscolar();

  const formAluno = document.getElementById("formAluno");
  if (formAluno && formAluno.dataset.configurado !== "true") {
    formAluno.dataset.configurado = "true";
    formAluno.addEventListener("submit", async evento => {
      evento.preventDefault();
      const senha = document.getElementById("senhaAluno").value;
      if (senha !== document.getElementById("confirmarSenhaAluno").value) {
        alert("As senhas do aluno não são iguais.");
        return;
      }
      if (!firebaseApi) return alert("Configure as credenciais do Firebase.");
      try {
        await firebaseApi.cadastrarAluno({
          nome: document.getElementById("nomeAluno").value.trim(),
          dataNascimento: document.getElementById("dataNascimento").value,
          anoEscolar: document.getElementById("anoEscolar").value,
          email: document.getElementById("emailAluno").value.trim().toLowerCase(),
          necessidade: document.getElementById("necessidadeAluno").value
        }, senha, document.getElementById("fotoAluno").files[0] || null);
        formAluno.reset();
        alert("Aluno cadastrado com sucesso!");
      } catch (erro) {
        alert(erro.message || "Não foi possível cadastrar o aluno.");
      }
    });
  }

  const formProfessor = document.getElementById("formProfessor");
  if (formProfessor) {
    try {
      const alunos = firebaseApi ? await firebaseApi.listarAlunos() : [];
      const opcoes = document.getElementById("opcoesTurmaProfessor");
      if (opcoes) {
        opcoes.innerHTML = alunos.length
          ? alunos.map(aluno => `<label><input type="checkbox" name="alunosTurmaProfessor" value="${escaparHtml(aluno.uid)}"><span>${escaparHtml(aluno.nome)} <small>${escaparHtml(aluno.email)}</small></span></label>`).join("")
          : "<p>Cadastre os alunos antes de selecionar a turma.</p>";
      }
    } catch (erro) {
      console.error("Erro ao listar alunos:", erro);
    }

    if (formProfessor.dataset.configurado !== "true") {
      formProfessor.dataset.configurado = "true";
      formProfessor.addEventListener("submit", async evento => {
        evento.preventDefault();
        const senha = document.getElementById("senhaProfessor").value;
        if (senha !== document.getElementById("confirmarSenhaProfessor").value) {
          document.getElementById("mensagemCadastroProfessor").textContent = "As senhas não são iguais.";
          return;
        }
        const alunoUIDs = Array.from(document.querySelectorAll("input[name='alunosTurmaProfessor']:checked"), campo => campo.value);
        try {
          await firebaseApi.cadastrarProfessor({
            nome: document.getElementById("nomeProfessor").value.trim(),
            materia: document.getElementById("materiaProfessor").value,
            email: document.getElementById("emailProfessor").value.trim().toLowerCase()
          }, senha, alunoUIDs);
          formProfessor.reset();
          document.getElementById("mensagemCadastroProfessor").textContent = "Professor cadastrado com sucesso.";
        } catch (erro) {
          document.getElementById("mensagemCadastroProfessor").textContent = erro.message || "Não foi possível cadastrar o professor.";
        }
      });
    }
  }

  await configurarListaAlunosCadastro();
}

async function configurarListaAlunosCadastro() {
  const lista = document.getElementById("listaAlunos");
  if (!lista || !firebaseApi) return;
  try {
    const alunos = await firebaseApi.listarAlunos();
    lista.innerHTML = alunos.map(aluno => `
      <article class="aluno-cadastrado">
        ${aluno.fotoURL ? `<img src="${escaparHtml(aluno.fotoURL)}" alt="Foto de ${escaparHtml(aluno.nome)}" loading="lazy">` : "<span>👤</span>"}
        <h3>${escaparHtml(aluno.nome)}</h3>
        <p>${escaparHtml(aluno.email)}</p>
      </article>`).join("") || "<p>Nenhum aluno cadastrado.</p>";
  } catch (erro) {
    lista.innerHTML = "<p>Não foi possível carregar os alunos.</p>";
  }
}

async function configurarAcessoAluno() {
  const area = document.getElementById("acessoAluno");
  if (!area) return;

  if (!usuarioAtual || !perfilAtual || perfilAtual.tipo !== "aluno") {
    if (perfilAtual?.tipo === "professor") {
      area.innerHTML = `<p>Esta sessão pertence a um professor.</p><button type="button" onclick="sairAluno()">Sair da conta</button>`;
      return;
    }
    area.innerHTML = `
      <h2>Acesso do aluno</h2>
      <form id="formAcessoAluno">
        <label for="emailAcessoAluno">E-mail</label>
        <input type="email" id="emailAcessoAluno" autocomplete="username" required>
        <label for="senhaAcessoAluno">Senha</label>
        <input type="password" id="senhaAcessoAluno" autocomplete="current-password" required>
        <button type="submit">Entrar</button>
        <p id="mensagemAcessoAluno" class="mensagem-autenticacao" role="status"></p>
      </form>`;
    document.getElementById("formAcessoAluno")?.addEventListener("submit", async evento => {
      evento.preventDefault();
      try {
        await firebaseApi.entrar(document.getElementById("emailAcessoAluno").value.trim(), document.getElementById("senhaAcessoAluno").value);
      } catch (erro) {
        document.getElementById("mensagemAcessoAluno").textContent = "E-mail ou senha incorretos.";
      }
    });
  } else {
    area.innerHTML = `
      <div><p>Aluno conectado: <strong>${escaparHtml(perfilAtual.nome)}</strong></p>
      <p>Ano atual: ${escaparHtml(nomeAnoEscolar(perfilAtual.anoEscolar))}</p></div>
      <form id="formAnoEscolarPerfil">
        <label for="anoEscolarPerfil">Ano escolar</label>
        <select id="anoEscolarPerfil" required>${gerarOpcoesAnoEscolar(perfilAtual.anoEscolar)}</select>
        <button type="submit">Atualizar ano</button>
      </form>
      <button type="button" onclick="sairAluno()">Sair da conta</button>`;
    document.getElementById("formAnoEscolarPerfil")?.addEventListener("submit", async evento => {
      evento.preventDefault();
      await firebaseApi.atualizarAnoEscolar(usuarioAtual.uid, document.getElementById("anoEscolarPerfil").value);
      window.location.reload();
    });
  }

  const cardFilosofia = document.querySelector("[data-atividade-ensino-medio]");
  if (cardFilosofia) cardFilosofia.hidden = !perfilAtual?.anoEscolar?.startsWith("medio-");
  document.querySelectorAll(".cards-atividades a.botao").forEach(link => {
    link.addEventListener("click", evento => {
      if (!perfilAtual || perfilAtual.tipo !== "aluno") {
        evento.preventDefault();
        area.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  });
}

async function sairAluno() {
  await firebaseApi.sair();
  sessionStorage.removeItem("eduEspecialAlunoAtivo");
  window.location.reload();
}

async function configurarAcessoProfessor() {
  const areaProfessor = document.getElementById("professor");
  const telaLogin = document.getElementById("loginProfessor");
  if (areaProfessor && telaLogin) {
    const autorizado = usuarioAtual && perfilAtual?.tipo === "professor";
    areaProfessor.hidden = !autorizado;
    telaLogin.hidden = autorizado;
    if (usuarioAtual && perfilAtual?.tipo === "aluno") {
      telaLogin.innerHTML = `<p>Acesso permitido somente para professores.</p><button type="button" onclick="sairProfessor()">Sair da conta</button>`;
      telaLogin.hidden = false;
    }
  }

  const formularioLogin = document.getElementById("formLoginProfessor");
  if (formularioLogin && formularioLogin.dataset.configurado !== "true") {
    formularioLogin.dataset.configurado = "true";
    formularioLogin.addEventListener("submit", async evento => {
      evento.preventDefault();
      try {
        await firebaseApi.entrar(document.getElementById("loginEmailProfessor").value.trim(), document.getElementById("loginSenhaProfessor").value);
      } catch (erro) {
        document.getElementById("mensagemLoginProfessor").textContent = "E-mail ou senha incorretos.";
      }
    });
  }

  if (usuarioAtual && perfilAtual?.tipo === "professor") {
    document.getElementById("nomeProfessorAtivo")?.replaceChildren(document.createTextNode(perfilAtual.nome));
    document.getElementById("materiaProfessorAtivo")?.replaceChildren(document.createTextNode(perfilAtual.materia || "não informada"));
    await atualizarPainelProfessor();
  }
}

async function sairProfessor() {
  await firebaseApi.sair();
  sessionStorage.removeItem("eduEspecialProfessorAutenticado");
  window.location.reload();
}

async function atualizarPainelProfessor() {
  if (!usuarioAtual || perfilAtual?.tipo !== "professor") return;
  const alunos = await firebaseApi.listarAlunosVinculados(usuarioAtual.uid);
  const atividades = await firebaseApi.listarAtividadesProfessor(usuarioAtual.uid);
  const lista = document.getElementById("listaAlunosProfessor");
  if (lista) lista.innerHTML = alunos.map(aluno => `<p><strong>${escaparHtml(aluno.nome)}</strong><br><small>${escaparHtml(aluno.email)}</small></p>`).join("") || "<p>Nenhum aluno vinculado.</p>";
  document.getElementById("resumoAlunos")?.replaceChildren(document.createTextNode(String(alunos.length)));
  document.getElementById("resumoAtividades")?.replaceChildren(document.createTextNode(String(atividades.length)));
  const respostas = await Promise.all(alunos.map(aluno => firebaseApi.obterHistorico(aluno.uid)));
  document.getElementById("resumoRespostas")?.replaceChildren(document.createTextNode(String(respostas.flat().length)));
  const listaAtividades = document.getElementById("listaAtividadesProfessor");
  if (listaAtividades) listaAtividades.innerHTML = atividades.map(atividade =>
    `<p><strong>${escaparHtml(atividade.nome)}</strong> — ${escaparHtml(atividade.materia)}
    <button type="button" onclick="excluirAtividade('${atividade.id}')">Excluir</button></p>`
  ).join("") || "<p>Nenhuma atividade cadastrada.</p>";
}

async function excluirAtividade(id) {
  if (!confirm("Deseja excluir esta atividade?")) return;
  try {
    await firebaseApi.excluirAtividade(id, usuarioAtual.uid);
    await atualizarPainelProfessor();
  } catch (erro) {
    alert(erro.message);
  }
}

async function gerenciarTurma() {
  const alunos = await firebaseApi.listarAlunos();
  const vinculados = await firebaseApi.listarAlunosVinculados(usuarioAtual.uid);
  const vinculadosSet = new Set(vinculados.map(aluno => aluno.uid));
  mostrarResultado(`
    <div class="formulario-atividade">
      <h2>👥 Alunos da turma</h2>
      <fieldset class="selecao-alunos-atividade">
        ${alunos.map(aluno => `<label><input type="checkbox" name="alunosTurmaProfessor" value="${aluno.uid}" ${vinculadosSet.has(aluno.uid) ? "checked" : ""}> ${escaparHtml(aluno.nome)}</label>`).join("")}
      </fieldset>
      <button type="button" onclick="salvarTurma()">Salvar turma</button>
    </div>`);
}

async function salvarTurma() {
  const uidAlunos = Array.from(document.querySelectorAll("input[name='alunosTurmaProfessor']:checked"), campo => campo.value);
  await firebaseApi.salvarTurma(usuarioAtual.uid, uidAlunos);
  await atualizarPainelProfessor();
  mostrarResultado("<p>Turma atualizada com sucesso.</p>");
}

function criarAtividade() {
  const opcoes = [{ valor: "Matemática", texto: "Matemática" }, { valor: "Português", texto: "Português" }, { valor: "Ciências", texto: "Ciências" }, { valor: "Geografia", texto: "Geografia" }, { valor: "Raciocínio", texto: "Raciocínio" }, { valor: "Criatividade", texto: "Criatividade" }, { valor: "Inglês", texto: "Inglês" }, { valor: "História", texto: "História" }, { valor: "Artes", texto: "Artes" }, { valor: "Filosofia", texto: "Filosofia" }];
  mostrarResultado(`
    <div class="formulario-atividade">
      <h2>📝 Criar atividade</h2>
      <label for="nomeAtividade">Nome da atividade</label><input id="nomeAtividade" required>
      <label for="descricaoAtividade">Descrição</label><textarea id="descricaoAtividade" rows="5" required></textarea>
      <label for="materiaAtividade">Matéria</label><select id="materiaAtividade">${opcoes.map(opcao => `<option>${opcao.texto}</option>`).join("")}</select>
      <label><input id="atividadeTodosAlunos" type="checkbox" checked> Enviar para todos os alunos</label>
      <button type="button" onclick="salvarAtividade()">Publicar atividade</button>
    </div>`);
}

async function salvarAtividade() {
  const nome = document.getElementById("nomeAtividade").value.trim();
  const descricao = document.getElementById("descricaoAtividade").value.trim();
  if (!nome || !descricao) return alert("Preencha o nome e a descrição.");
  const alunos = await firebaseApi.listarAlunosVinculados(usuarioAtual.uid);
  await firebaseApi.criarAtividade({
    nome,
    descricao,
    materia: document.getElementById("materiaAtividade").value,
    nivel: "medio",
    professorUID: usuarioAtual.uid,
    destinatarios: alunos.map(aluno => aluno.uid),
    todosDaTurma: document.getElementById("atividadeTodosAlunos").checked
  });
  await atualizarPainelProfessor();
  mostrarResultado("<h2>✅ Atividade criada!</h2>");
}

function mostrarResultado(texto, destino = "resultadoProfessor") {
  const conteudo = document.getElementById("conteudoAcaoProfessor");
  const visao = document.getElementById("visaoAcaoProfessor");
  if (conteudo && visao?.dataset.ativa === "true") conteudo.innerHTML = texto;
  else if (document.getElementById(destino)) document.getElementById(destino).innerHTML = texto;
}

async function verDesempenho() {
  if (!usuarioAtual || perfilAtual?.tipo !== "professor") return;
  const alunos = await firebaseApi.listarAlunosVinculados(usuarioAtual.uid);
  const resultado = await Promise.all(alunos.map(async aluno => {
    const progresso = await firebaseApi.obterProgresso(aluno.uid);
    const historico = await firebaseApi.obterHistorico(aluno.uid);
    const precisao = progresso?.questoesRespondidas ? Math.round(progresso.acertos / progresso.questoesRespondidas * 100) : 0;
    return `<article class="desempenho-aluno"><h3>${escaparHtml(aluno.nome)}</h3><p>Precisão: <strong>${precisao}%</strong></p><p>Atividades: <strong>${progresso?.atividadesConcluidas || 0}</strong></p><p>Rating: <strong>${progresso?.rating || 1000}</strong></p><p>Pontos: <strong>${progresso?.pontos || 0}</strong></p><p>Respostas recentes: ${historico.length}</p></article>`;
  }));
  mostrarResultado(`<h2>📊 Desempenho por aluno</h2>${resultado.join("") || "<p>Nenhum aluno vinculado.</p>"}`, "resultadoDesempenhoProfessor");
}

async function verAtividades() {
  const atividades = await firebaseApi.listarAtividadesProfessor(usuarioAtual.uid);
  mostrarResultado(`<h2>📚 Atividades publicadas</h2>${atividades.map(atividade => `<p><strong>${escaparHtml(atividade.nome)}</strong> — ${escaparHtml(atividade.materia)}<br>${escaparHtml(atividade.descricao)}</p>`).join("") || "<p>Nenhuma atividade cadastrada.</p>"}`);
}

async function exibirAtividadesParaAluno() {
  const destino = document.getElementById("atividadesProfessor");
  if (!destino || !usuarioAtual || perfilAtual?.tipo !== "aluno") return;
  try {
    const atividades = await firebaseApi.listarAtividadesAluno(usuarioAtual.uid);
    destino.innerHTML = atividades.map(atividade =>
      `<article><h3>${escaparHtml(atividade.nome)}</h3><p>${escaparHtml(atividade.materia)}</p><p>${escaparHtml(atividade.descricao)}</p></article>`
    ).join("") || "";
  } catch (erro) {
    console.error("Erro ao listar atividades:", erro);
  }
}

async function registrarResultado(materia, acertos, totalQuestoes, nomeAtividade) {
  if (!usuarioAtual || perfilAtual?.tipo !== "aluno") return;
  const progresso = await firebaseApi.obterProgresso(usuarioAtual.uid);
  const rating = progresso?.rating || 1000;
  let nivelAtual = progresso?.nivelAtual || "medio";
  if (acertos / totalQuestoes >= 0.8) nivelAtual = nivelAtual === "facil" ? "medio" : nivelAtual === "medio" ? "dificil" : "dificil";
  else if (acertos / totalQuestoes < 0.4) nivelAtual = nivelAtual === "dificil" ? "medio" : nivelAtual === "medio" ? "facil" : "facil";
  await firebaseApi.registrarResultado({
    alunoUID: usuarioAtual.uid,
    atividadeID: nomeAtividade,
    materia,
    acertos,
    erros: totalQuestoes - acertos,
    totalQuestoes,
    rating,
    nivelAtual
  });
}

async function salvarProgressoAdaptativo(materia, acertos, totalQuestoes, nomeAtividade, rating, nivelAtual) {
  if (!usuarioAtual || perfilAtual?.tipo !== "aluno") return;
  await firebaseApi.registrarResultado({
    alunoUID: usuarioAtual.uid,
    atividadeID: nomeAtividade,
    materia,
    acertos,
    erros: totalQuestoes - acertos,
    totalQuestoes,
    rating,
    nivelAtual
  });
}

async function atualizarProgresso() {
  if (!usuarioAtual || perfilAtual?.tipo !== "aluno") return;
  const progresso = await firebaseApi.obterProgresso(usuarioAtual.uid);
  if (!progresso) return;
  const precisao = progresso.questoesRespondidas ? Math.round(progresso.acertos / progresso.questoesRespondidas * 100) : 0;
  document.getElementById("progressoGeral")?.replaceChildren(document.createTextNode(`${precisao}%`));
  document.getElementById("atividadesConcluidas")?.replaceChildren(document.createTextNode(String(progresso.atividadesConcluidas || 0)));
  document.getElementById("pontos")?.replaceChildren(document.createTextNode(String(progresso.pontos || 0)));
  document.getElementById("percentualGeral")?.replaceChildren(document.createTextNode(`${precisao}% concluído`));
  document.getElementById("barraGeral")?.style.setProperty("width", `${precisao}%`);
  document.getElementById("metaTexto")?.replaceChildren(document.createTextNode(`Você acertou ${progresso.acertos || 0} de ${progresso.questoesRespondidas || 0} questões!`));
  const materias = document.getElementById("progressoMaterias");
  if (materias) {
    materias.innerHTML = Object.entries(progresso.materias || {}).map(([materia, dados]) => {
      const percentual = dados.total ? Math.round(dados.acertos / dados.total * 100) : 0;
      return `<div class="materia"><p>${escaparHtml(materia)} <strong>${percentual}%</strong></p><div class="barra"><div class="barra-preenchida" style="width:${percentual}%"></div></div></div>`;
    }).join("") || "<p>Nenhuma atividade realizada.</p>";
  }
  const historico = await firebaseApi.obterHistorico(usuarioAtual.uid);
  const listaHistorico = document.getElementById("listaHistoricoAtividades");
  if (listaHistorico) listaHistorico.innerHTML = historico.slice(-10).reverse().map(item =>
    `<p><strong>${escaparHtml(item.atividadeID)}</strong>: ${item.acertos}/${item.totalQuestoes} acertos</p>`
  ).join("") || "<p>Nenhuma atividade concluída.</p>";
  const conteudo = document.getElementById("conteudoProgresso");
  if (conteudo) conteudo.hidden = false;
}

async function inicializarPagina() {
  configurarAcessibilidade();
  await configurarAcessoAluno();
  await configurarAcessoProfessor();
  await configurarCadastro();
  await atualizarProgresso();
  await exibirAtividadesParaAluno();
}

window.abrirAcaoCardProfessor = tipo => {
  if (tipo === "alunos") gerenciarTurma();
  if (tipo === "criar-atividade") criarAtividade();
  if (tipo === "desempenho") verDesempenho();
  if (tipo === "atividades") verAtividades();
};
window.verAlunos = gerenciarTurma;
window.criarAtividade = criarAtividade;
window.salvarAtividade = salvarAtividade;
window.salvarTurma = salvarTurma;
window.verDesempenho = verDesempenho;
window.verAtividades = verAtividades;
window.excluirAtividade = excluirAtividade;
window.sairAluno = sairAluno;
window.sairProfessor = sairProfessor;
window.registrarResultado = registrarResultado;
window.escaparHtml = escaparHtml;
window.salvarProgressoAdaptativo = salvarProgressoAdaptativo;
window.obterProfessorAtivo = () => perfilAtual?.tipo === "professor" ? perfilAtual : null;
window.obterAlunosDaTurma = () => firebaseApi?.listarAlunosVinculados(usuarioAtual?.uid);

document.addEventListener("DOMContentLoaded", iniciarFirebase);
