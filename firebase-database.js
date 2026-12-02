import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  increment
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export function observarUsuario(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function cadastrarAluno(dados, senha, arquivoFoto) {
  const credencial = await createUserWithEmailAndPassword(auth, dados.email, senha);
  let fotoURL = "";
  if (arquivoFoto) {
    const fotoRef = ref(storage, `alunos/${credencial.user.uid}/foto`);
    await uploadBytes(fotoRef, arquivoFoto);
    fotoURL = await getDownloadURL(fotoRef);
  }
  await updateProfile(credencial.user, { displayName: dados.nome, photoURL: fotoURL || null });
  await setDoc(doc(db, "usuarios", credencial.user.uid), {
    uid: credencial.user.uid,
    nome: dados.nome,
    email: dados.email,
    tipo: "aluno",
    dataNascimento: dados.dataNascimento,
    anoEscolar: dados.anoEscolar,
    necessidadeApoio: dados.necessidade,
    fotoURL,
    professorUIDs: [],
    alunoUIDs: [],
    criadoEm: serverTimestamp()
  });
  await setDoc(doc(db, "progresso", credencial.user.uid), {
    id: credencial.user.uid,
    alunoUID: credencial.user.uid,
    atividadesConcluidas: 0,
    questoesRespondidas: 0,
    acertos: 0,
    erros: 0,
    pontos: 0,
    rating: 1000,
    nivelAtual: "medio",
    materias: {},
    atualizadoEm: serverTimestamp()
  });
  return credencial.user;
}

export async function cadastrarProfessor(dados, senha, alunoUIDs) {
  const credencial = await createUserWithEmailAndPassword(auth, dados.email, senha);
  await updateProfile(credencial.user, { displayName: dados.nome });
  await setDoc(doc(db, "usuarios", credencial.user.uid), {
    uid: credencial.user.uid,
    nome: dados.nome,
    email: dados.email,
    tipo: "professor",
    materia: dados.materia,
    professorUIDs: [],
    alunoUIDs,
    criadoEm: serverTimestamp()
  });
  await Promise.all(alunoUIDs.map(async alunoUID => {
    const alunoRef = doc(db, "usuarios", alunoUID);
    const aluno = await getDoc(alunoRef);
    if (aluno.exists()) {
      await updateDoc(alunoRef, { professorUIDs: arrayUnion(credencial.user.uid) });
    }
  }));
  return credencial.user;
}

export function entrar(email, senha) {
  return signInWithEmailAndPassword(auth, email, senha);
}

export function sair() {
  return signOut(auth);
}

export async function obterPerfil(uid) {
  const perfil = await getDoc(doc(db, "usuarios", uid));
  return perfil.exists() ? perfil.data() : null;
}

export async function listarAlunos() {
  const snapshot = await getDocs(query(collection(db, "usuarios"), where("tipo", "==", "aluno")));
  return snapshot.docs.map(item => item.data());
}

export async function listarAlunosVinculados(professorUID) {
  const snapshot = await getDocs(query(collection(db, "usuarios"), where("professorUIDs", "array-contains", professorUID)));
  return snapshot.docs.map(item => item.data());
}

export async function atualizarAnoEscolar(uid, anoEscolar) {
  await updateDoc(doc(db, "usuarios", uid), { anoEscolar });
}

export async function salvarTurma(professorUID, alunoUIDs) {
  await updateDoc(doc(db, "usuarios", professorUID), { alunoUIDs });
  const alunos = await listarAlunos();
  await Promise.all(alunos.map(aluno => {
    const professorUIDs = aluno.professorUIDs || [];
    const deveVincular = alunoUIDs.includes(aluno.uid);
    const novos = deveVincular ? [...new Set([...professorUIDs, professorUID])] : professorUIDs.filter(uid => uid !== professorUID);
    return updateDoc(doc(db, "usuarios", aluno.uid), { professorUIDs: novos });
  }));
}

export async function criarAtividade(dados) {
  return addDoc(collection(db, "atividades"), {
    ...dados,
    ativa: true,
    dataCriacao: serverTimestamp()
  });
}

export async function listarAtividadesProfessor(professorUID) {
  const snapshot = await getDocs(query(collection(db, "atividades"), where("professorUID", "==", professorUID)));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}

export async function listarAtividadesAluno(alunoUID) {
  const snapshot = await getDocs(query(collection(db, "atividades"), where("ativa", "==", true)));
  return snapshot.docs
    .map(item => ({ id: item.id, ...item.data() }))
    .filter(item => item.destinatarios.includes(alunoUID) || item.todosDaTurma);
}

export async function excluirAtividade(id, professorUID) {
  const refAtividade = doc(db, "atividades", id);
  const atividade = await getDoc(refAtividade);
  if (!atividade.exists() || atividade.data().professorUID !== professorUID) {
    throw new Error("Você não tem permissão para excluir esta atividade.");
  }
  await deleteDoc(refAtividade);
}

export async function obterProgresso(alunoUID) {
  const snapshot = await getDoc(doc(db, "progresso", alunoUID));
  return snapshot.exists() ? snapshot.data() : null;
}

export async function registrarResultado(dados) {
  const progressoRef = doc(db, "progresso", dados.alunoUID);
  const progresso = await getDoc(progressoRef);
  const atual = progresso.exists() ? progresso.data() : {};
  const materias = atual.materias || {};
  const materia = materias[dados.materia] || { acertos: 0, erros: 0, total: 0, atividadesConcluidas: 0 };
  materia.acertos += dados.acertos;
  materia.erros += dados.erros;
  materia.total += dados.totalQuestoes;
  materia.atividadesConcluidas += 1;
  materias[dados.materia] = materia;

  await updateDoc(progressoRef, {
    atividadesConcluidas: increment(1),
    questoesRespondidas: increment(dados.totalQuestoes),
    acertos: increment(dados.acertos),
    erros: increment(dados.erros),
    pontos: increment(dados.acertos * 10),
    rating: dados.rating,
    nivelAtual: dados.nivelAtual,
    materias,
    atualizadoEm: serverTimestamp()
  }).catch(async () => {
    await setDoc(progressoRef, {
      id: dados.alunoUID,
      alunoUID: dados.alunoUID,
      atividadesConcluidas: 1,
      questoesRespondidas: dados.totalQuestoes,
      acertos: dados.acertos,
      erros: dados.erros,
      pontos: dados.acertos * 10,
      rating: dados.rating,
      nivelAtual: dados.nivelAtual,
      materias,
      atualizadoEm: serverTimestamp()
    });
  });

  await addDoc(collection(db, "respostas"), {
    alunoUID: dados.alunoUID,
    atividadeID: dados.atividadeID || dados.materia,
    resposta: dados.resposta || "",
    correta: dados.acertos === dados.totalQuestoes,
    materia: dados.materia,
    acertos: dados.acertos,
    totalQuestoes: dados.totalQuestoes,
    dataResposta: serverTimestamp()
  });
  await addDoc(collection(db, "historico"), {
    alunoUID: dados.alunoUID,
    atividadeID: dados.atividadeID || dados.materia,
    acertos: dados.acertos,
    totalQuestoes: dados.totalQuestoes,
    pontuacao: dados.acertos * 10,
    nivel: dados.nivelAtual,
    dataConclusao: serverTimestamp()
  });
}

export async function obterHistorico(alunoUID) {
  const snapshot = await getDocs(query(collection(db, "historico"), where("alunoUID", "==", alunoUID)));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}
