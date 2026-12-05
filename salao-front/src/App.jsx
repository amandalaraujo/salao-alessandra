import { useEffect, useState } from 'react';
import './App.css';
import Admin from './Admin';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

const TELEFONE_SALAO = '5516992081137'; // WhatsApp do salão

function gerarProximosDias(qtd = 14) {
  const dias = [];
  const hoje = new Date();
  const nomesSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

  for (let i = 0; i < qtd; i++) {
    const d = new Date(hoje);
    d.setDate(hoje.getDate() + i);

    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');

    dias.push({
      iso: `${ano}-${mes}-${dia}`,
      semana: i === 0 ? 'HOJE' : nomesSemana[d.getDay()],
      numero: dia,
      mesAno: d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
    });
  }
  return dias;
}

function formatarTelefone(valor) {
  const nums = valor.replace(/\D/g, '').slice(0, 11);
  if (nums.length <= 2) return nums;
  if (nums.length <= 7) return `(${nums.slice(0, 2)}) ${nums.slice(2)}`;
  return `(${nums.slice(0, 2)}) ${nums.slice(2, 7)}-${nums.slice(7)}`;
}

function agruparHorariosPorTurno(horarios) {
  const grupos = [
    { titulo: 'Manhã', slots: [] },
    { titulo: 'Tarde', slots: [] },
    { titulo: 'Noite', slots: [] },
  ];

  horarios.forEach((hora) => {
    const h = Number(hora.split(':')[0]);
    if (h < 12) grupos[0].slots.push(hora);
    else if (h < 18) grupos[1].slots.push(hora);
    else grupos[2].slots.push(hora);
  });

  return grupos.filter((g) => g.slots.length > 0);
}

export default function App() {
  const [modoAdmin, setModoAdmin] = useState(
    () => window.location.hash === '#admin' || window.location.pathname === '/admin'
  );

  if (modoAdmin) {
    return (
      <Admin
        onVoltarCliente={() => {
          window.history.replaceState(null, '', '/');
          setModoAdmin(false);
        }}
      />
    );
  }

  const [servicos, setServicos] = useState([]);
  const [busca, setBusca] = useState('');
  const [categoriaAtiva, setCategoriaAtiva] = useState('Todos');

  const [etapa, setEtapa] = useState('catalogo');
  const [servicoSelecionado, setServicoSelecionado] = useState(null);

  const diasDisponiveis = gerarProximosDias(14);
  const [dataSelecionada, setDataSelecionada] = useState(diasDisponiveis[0].iso);
  const [horariosLivres, setHorariosLivres] = useState([]);
  const [carregandoHorarios, setCarregandoHorarios] = useState(false);
  const [horarioSelecionado, setHorarioSelecionado] = useState('');

  const [clienteNome, setClienteNome] = useState('');
  const [clienteTel, setClienteTel] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [resumoFinal, setResumoFinal] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/servicos`)
      .then((res) => res.json())
      .then((data) => setServicos(data))
      .catch(() => setErro('Não foi possível carregar os serviços.'));
  }, []);

  useEffect(() => {
    if (!servicoSelecionado || !dataSelecionada) return;

    setCarregandoHorarios(true);
    setHorarioSelecionado('');
    setErro('');

    fetch(`${API_URL}/horarios-disponiveis?data=${dataSelecionada}&servicoId=${servicoSelecionado.id}`)
      .then((res) => res.json())
      .then((data) => {
        setHorariosLivres(Array.isArray(data) ? data : []);
      })
      .catch(() => setErro('Erro ao buscar horários disponíveis.'))
      .finally(() => setCarregandoHorarios(false));
  }, [servicoSelecionado, dataSelecionada]);

  const categorias = ['Todos', ...new Set(servicos.map((s) => s.categoria))];

  const servicosFiltrados = servicos.filter((s) => {
    const bateCategoria = categoriaAtiva === 'Todos' || s.categoria === categoriaAtiva;
    const bateBusca =
      s.nome.toLowerCase().includes(busca.toLowerCase()) ||
      (s.descricao && s.descricao.toLowerCase().includes(busca.toLowerCase()));
    return bateCategoria && bateBusca;
  });

  const diaObjSelecionado =
    diasDisponiveis.find((d) => d.iso === dataSelecionada) || diasDisponiveis[0];
  const turnosDisponiveis = agruparHorariosPorTurno(horariosLivres);

  function abrirAgendamento(servico) {
    setServicoSelecionado(servico);
    setEtapa('horario');
    setErro('');
  }

  async function finalizarAgendamento(e) {
    e.preventDefault();
    setErro('');
    setEnviando(true);

    try {
      const resp = await fetch(`${API_URL}/agendamentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          servico_id: servicoSelecionado.id,
          cliente_nome: clienteNome,
          cliente_tel: clienteTel,
          data: dataSelecionada,
          horario: horarioSelecionado,
        }),
      });

      const json = await resp.json();
      if (!resp.ok) {
        setErro(json.erro || 'Erro ao confirmar agendamento.');
        return;
      }

      setResumoFinal({
        servico: servicoSelecionado.nome,
        preco: servicoSelecionado.preco,
        data: dataSelecionada.split('-').reverse().join('/'),
        horario: horarioSelecionado,
        nome: clienteNome,
      });
      setEtapa('confirmado');
    } catch {
      setErro('Falha de conexão com o servidor.');
    } finally {
      setEnviando(false);
    }
  }

  function linkWhatsApp() {
    if (!resumoFinal) return '#';
    const texto = `Olá! Acabei de agendar pelo site:\n\n*Serviço:* ${resumoFinal.servico}\n*Data:* ${resumoFinal.data} às ${resumoFinal.horario}\n*Cliente:* ${resumoFinal.nome}`;
    return `https://wa.me/${TELEFONE_SALAO}?text=${encodeURIComponent(texto)}`;
  }

  return (
    <div className="app-shell">
      {/* TELA 1: CATÁLOGO DE SERVIÇOS */}
      {etapa === 'catalogo' && (
        <>
          <header className="header-dark">
            <div className="header-topo">
              <div>
                <span className="header-subtitulo">Agendamento Online</span>
                <h1>Salão Alessandra</h1>
              </div>
              <div className="avatar-circulo">SA</div>
            </div>
          </header>

          <div className="conteudo-principal">
            <div className="banner-destaque">
              <span className="tag-banner">HORÁRIO MARCADO</span>
              <h2>Realce sua beleza sem fila de espera</h2>
              <p>Escolha o procedimento abaixo e reserve seu horário em segundos.</p>
            </div>

            <div className="busca-wrapper">
              <input
                type="text"
                className="input-busca"
                placeholder="Buscar procedimento..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>

            <div className="secao-cabecalho">
              <h3>Categorias</h3>
            </div>
            <div className="categorias-scroll">
              {categorias.map((cat) => (
                <button
                  key={cat}
                  className={`pill-cat ${categoriaAtiva === cat ? 'ativa' : ''}`}
                  onClick={() => setCategoriaAtiva(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="secao-cabecalho">
              <h3>Serviços ({servicosFiltrados.length})</h3>
            </div>

            <main className="lista-servicos">
              {servicosFiltrados.map((servico) => (
                <div
                  key={servico.id}
                  className="card-servico"
                  onClick={() => abrirAgendamento(servico)}
                >
                  <div className="card-info">
                    <span className="card-categoria">{servico.categoria}</span>
                    <h4>{servico.nome}</h4>
                    <p>{servico.descricao}</p>
                    <div className="card-meta">
                      <span className="preco">
                        R$ {Number(servico.preco).toFixed(2).replace('.', ',')}
                      </span>
                      <span className="duracao">{servico.duracao_minutos} min</span>
                    </div>
                  </div>
                  <div className="card-botao-seta">→</div>
                </div>
              ))}
            </main>
          </div>
        </>
      )}

      {/* TELA 2: ESCOLHA DE DATA E HORÁRIO */}
      {etapa === 'horario' && servicoSelecionado && (
        <>
          <header className="header-dark header-compacto">
            <div className="nav-voltar">
              <button onClick={() => setEtapa('catalogo')}>←</button>
              <h2>Agendar Horário</h2>
              <span className="espacador" />
            </div>

            <div className="mes-atual">{diaObjSelecionado.mesAno}</div>

            <div className="dias-scroll">
              {diasDisponiveis.map((d) => (
                <button
                  key={d.iso}
                  className={`pill-dia ${dataSelecionada === d.iso ? 'selecionado' : ''}`}
                  onClick={() => setDataSelecionada(d.iso)}
                >
                  <small>{d.semana}</small>
                  <strong>{d.numero}</strong>
                </button>
              ))}
            </div>
          </header>

          <div className="conteudo-principal">
            <div className="resumo-servico-card">
              <div>
                <small>Procedimento selecionado</small>
                <strong>{servicoSelecionado.nome}</strong>
              </div>
              <div className="resumo-valores">
                <strong>R$ {Number(servicoSelecionado.preco).toFixed(2).replace('.', ',')}</strong>
                <span>{servicoSelecionado.duracao_minutos} min</span>
              </div>
            </div>

            <h3 className="titulo-bloco">Horários disponíveis</h3>

            {carregandoHorarios ? (
              <p className="aviso-texto">Buscando horários livres...</p>
            ) : turnosDisponiveis.length === 0 ? (
              <div className="estado-vazio">
                <p>Nenhum horário disponível nesta data.</p>
                <small>Selecione outro dia acima.</small>
              </div>
            ) : (
              <div className="timeline-turnos">
                {turnosDisponiveis.map((turno) => (
                  <div key={turno.titulo} className="turno-bloco">
                    <div className="turno-titulo">
                      <span className="ponto-timeline" />
                      <span>{turno.titulo}</span>
                    </div>
                    <div className="grade-horarios">
                      {turno.slots.map((hora) => (
                        <button
                          key={hora}
                          className={`slot-hora ${horarioSelecionado === hora ? 'selecionado' : ''}`}
                          onClick={() => setHorarioSelecionado(hora)}
                        >
                          {hora}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {erro && <p className="erro-msg">{erro}</p>}

            <button
              className="btn-principal"
              disabled={!horarioSelecionado}
              onClick={() => setEtapa('dados')}
            >
              Continuar
            </button>
          </div>
        </>
      )}

      {/* TELA 3: SEUS DADOS */}
      {etapa === 'dados' && (
        <>
          <header className="header-dark header-compacto">
            <div className="nav-voltar">
              <button type="button" onClick={() => setEtapa('horario')}>
                ←
              </button>
              <h2>Seus Dados</h2>
              <span className="espacador" />
            </div>
          </header>

          <form className="conteudo-principal" onSubmit={finalizarAgendamento}>
            <div className="resumo-servico-card">
              <div>
                <small>
                  {diaObjSelecionado.numero}/{dataSelecionada.split('-')[1]} às {horarioSelecionado}
                </small>
                <strong>{servicoSelecionado.nome}</strong>
              </div>
              <div className="resumo-valores">
                <strong>R$ {Number(servicoSelecionado.preco).toFixed(2).replace('.', ',')}</strong>
              </div>
            </div>

            <div className="campo-form">
              <label>WhatsApp para contato</label>
              <input
                type="tel"
                placeholder="(16) 99999-9999"
                value={clienteTel}
                onChange={(e) => setClienteTel(formatarTelefone(e.target.value))}
                required
              />
            </div>

            <div className="campo-form">
              <label>Nome e sobrenome</label>
              <input
                type="text"
                placeholder="Ex.: Maria Silva"
                value={clienteNome}
                onChange={(e) => setClienteNome(e.target.value)}
                required
              />
            </div>

            <p className="texto-auxiliar">
              Sem cadastro ou senha. Usamos seu WhatsApp apenas para confirmar o horário.
            </p>

            {erro && <p className="erro-msg">{erro}</p>}

            <button
              type="submit"
              className="btn-principal"
              disabled={enviando || clienteTel.length < 14 || clienteNome.trim().length < 3}
            >
              {enviando ? 'Confirmando...' : 'Confirmar Agendamento'}
            </button>
          </form>
        </>
      )}

      {/* TELA 4: COMPROVANTE */}
      {etapa === 'confirmado' && resumoFinal && (
        <div className="conteudo-principal tela-sucesso">
          <div className="check-icone">✓</div>
          <h2>Agendamento Confirmado</h2>
          <p className="texto-auxiliar">Seu horário já está reservado na agenda do salão.</p>

          <div className="card-comprovante">
            <div className="linha-comprovante">
              <span>Procedimento</span>
              <strong>{resumoFinal.servico}</strong>
            </div>
            <div className="linha-comprovante">
              <span>Data e Horário</span>
              <strong>
                {resumoFinal.data} • {resumoFinal.horario}
              </strong>
            </div>
            <div className="linha-comprovante">
              <span>Valor</span>
              <strong>R$ {Number(resumoFinal.preco).toFixed(2).replace('.', ',')}</strong>
            </div>
            <div className="linha-comprovante">
              <span>Cliente</span>
              <strong>{resumoFinal.nome}</strong>
            </div>
          </div>

          <a href={linkWhatsApp()} target="_blank" rel="noreferrer" className="btn-principal btn-link">
            Enviar comprovante no WhatsApp
          </a>

          <button
            className="btn-secundario"
            onClick={() => {
              setEtapa('catalogo');
              setServicoSelecionado(null);
              setHorarioSelecionado('');
            }}
          >
            Voltar ao início
          </button>
        </div>
      )}
    </div>
  );
}