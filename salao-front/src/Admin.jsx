import { useEffect, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function dataHojeISO() {
    const d = new Date();
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function formatarHoraSP(isoString) {
    return new Date(isoString).toLocaleTimeString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function linkWhatsAppCliente(tel, nome, servico, hora) {
    const limpo = tel.replace(/\D/g, '');
    const comDDI = limpo.startsWith('55') ? limpo : `55${limpo}`;
    const msg = `Olá ${nome}, tudo bem? Passando para confirmar seu horário de *${servico}* hoje às *${hora}* no Salão Alessandra.`;
    return `https://wa.me/${comDDI}?text=${encodeURIComponent(msg)}`;
}

export default function Admin({ onVoltarCliente }) {
    const [pin, setPin] = useState(() => sessionStorage.getItem('salao_admin_pin') || '');
    const [autenticado, setAutenticado] = useState(false);
    const [erroLogin, setErroLogin] = useState('');

    const [aba, setAba] = useState('agenda'); // 'agenda' | 'servicos' | 'horarios'
    const [dataFiltro, setDataFiltro] = useState(dataHojeISO());
    const [agendamentos, setAgendamentos] = useState([]);
    const [servicos, setServicos] = useState([]);
    const [horarios, setHorarios] = useState([]);
    const [carregando, setCarregando] = useState(false);

    // Formulário novo serviço
    const [novoServico, setNovoServico] = useState({
        nome: '',
        descricao: '',
        preco: '',
        duracao_minutos: '60',
        categoria: 'Cabelo',
    });

    const headersAdmin = {
        'Content-Type': 'application/json',
        'x-admin-pin': pin,
    };

    async function validarPin(pinParaTestar) {
        setErroLogin('');
        try {
            const resp = await fetch(`${API_URL}/admin/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pin: pinParaTestar }),
            });
            if (resp.ok) {
                sessionStorage.setItem('salao_admin_pin', pinParaTestar);
                setAutenticado(true);
            } else {
                sessionStorage.removeItem('salao_admin_pin');
                setErroLogin('PIN incorreto.');
            }
        } catch {
            setErroLogin('Erro ao conectar com o servidor.');
        }
    }

    useEffect(() => {
        if (pin) validarPin(pin);
    }, []);

    useEffect(() => {
        if (!autenticado) return;
        if (aba === 'agenda') carregarAgenda();
        if (aba === 'servicos') carregarServicos();
        if (aba === 'horarios') carregarHorarios();
    }, [autenticado, aba, dataFiltro]);

    async function carregarAgenda() {
        setCarregando(true);
        try {
            const resp = await fetch(`${API_URL}/admin/agendamentos?data=${dataFiltro}`, {
                headers: headersAdmin,
            });
            const data = await resp.json();
            setAgendamentos(Array.isArray(data) ? data : []);
        } finally {
            setCarregando(false);
        }
    }

    async function cancelarAgendamento(id) {
        if (!window.confirm('Deseja cancelar este agendamento e liberar o horário?')) return;
        await fetch(`${API_URL}/admin/agendamentos/${id}/cancelar`, {
            method: 'PATCH',
            headers: headersAdmin,
        });
        carregarAgenda();
    }

    async function carregarServicos() {
        setCarregando(true);
        try {
            const resp = await fetch(`${API_URL}/admin/servicos`, { headers: headersAdmin });
            const data = await resp.json();
            setServicos(Array.isArray(data) ? data : []);
        } finally {
            setCarregando(false);
        }
    }

    async function criarServico(e) {
        e.preventDefault();
        const resp = await fetch(`${API_URL}/admin/servicos`, {
            method: 'POST',
            headers: headersAdmin,
            body: JSON.stringify(novoServico),
        });
        if (resp.ok) {
            setNovoServico({
                nome: '',
                descricao: '',
                preco: '',
                duracao_minutos: '60',
                categoria: 'Cabelo',
            });
            carregarServicos();
        }
    }

    async function alternarAtivoServico(id) {
        await fetch(`${API_URL}/admin/servicos/${id}/ativo`, {
            method: 'PATCH',
            headers: headersAdmin,
        });
        carregarServicos();
    }

    async function carregarHorarios() {
        setCarregando(true);
        try {
            const resp = await fetch(`${API_URL}/admin/horarios`, { headers: headersAdmin });
            const data = await resp.json();
            setHorarios(Array.isArray(data) ? data : []);
        } finally {
            setCarregando(false);
        }
    }

    function atualizarCampoHorario(diaSemana, campo, valor) {
        setHorarios((prev) =>
            prev.map((h) => (h.dia_semana === diaSemana ? { ...h, [campo]: valor } : h))
        );
    }

    async function salvarHorarioDia(item) {
        await fetch(`${API_URL}/admin/horarios/${item.dia_semana}`, {
            method: 'PUT',
            headers: headersAdmin,
            body: JSON.stringify(item),
        });
        alert(`Horário de ${DIAS_SEMANA[item.dia_semana]} atualizado!`);
    }

    // TELA DE LOGIN DO ADMIN
    if (!autenticado) {
        return (
            <div className="app-shell">
                <header className="header-dark header-compacto">
                    <div className="nav-voltar">
                        <button onClick={onVoltarCliente}>←</button>
                        <h2>Área do Salão</h2>
                        <span className="espacador" />
                    </div>
                </header>

                <form
                    className="conteudo-principal"
                    onSubmit={(e) => {
                        e.preventDefault();
                        validarPin(pin);
                    }}
                >
                    <div className="campo-form">
                        <label>Digite o PIN de acesso</label>
                        <input
                            type="password"
                            inputMode="numeric"
                            placeholder="••••"
                            value={pin}
                            onChange={(e) => setPin(e.target.value)}
                            required
                        />
                    </div>
                    {erroLogin && <p className="erro-msg">{erroLogin}</p>}
                    <button type="submit" className="btn-principal">
                        Entrar no Painel
                    </button>
                </form>
            </div>
        );
    }

    const confirmados = agendamentos.filter((a) => a.status === 'confirmado');
    const faturamentoPrevisto = confirmados.reduce((acc, item) => acc + Number(item.preco), 0);

    return (
        <div className="app-shell">
            <header className="header-dark header-compacto">
                <div className="nav-voltar">
                    <button onClick={onVoltarCliente} title="Ver site como cliente">
                        ←
                    </button>
                    <h2>Painel Administrativo</h2>
                    <button
                        onClick={() => {
                            sessionStorage.removeItem('salao_admin_pin');
                            setAutenticado(false);
                            setPin('');
                        }}
                        style={{ fontSize: '12px', width: 'auto', padding: '0 10px' }}
                    >
                        Sair
                    </button>
                </div>

                <div className="admin-tabs">
                    <button
                        className={`admin-tab ${aba === 'agenda' ? 'ativa' : ''}`}
                        onClick={() => setAba('agenda')}
                    >
                        Agenda
                    </button>
                    <button
                        className={`admin-tab ${aba === 'servicos' ? 'ativa' : ''}`}
                        onClick={() => setAba('servicos')}
                    >
                        Serviços
                    </button>
                    <button
                        className={`admin-tab ${aba === 'horarios' ? 'ativa' : ''}`}
                        onClick={() => setAba('horarios')}
                    >
                        Expediente
                    </button>
                </div>
            </header>

            <div className="conteudo-principal">
                {/* ABA 1: AGENDA DO DIA */}
                {aba === 'agenda' && (
                    <>
                        <div className="campo-form">
                            <label>Data da agenda</label>
                            <input
                                type="date"
                                value={dataFiltro}
                                onChange={(e) => setDataFiltro(e.target.value)}
                            />
                        </div>

                        <div className="admin-resumo-grid">
                            <div className="admin-metrica">
                                <small>Agendados</small>
                                <strong>{confirmados.length}</strong>
                            </div>
                            <div className="admin-metrica">
                                <small>Previsão do dia</small>
                                <strong>R$ {faturamentoPrevisto.toFixed(2).replace('.', ',')}</strong>
                            </div>
                        </div>

                        {carregando ? (
                            <p className="aviso-texto">Carregando agenda...</p>
                        ) : agendamentos.length === 0 ? (
                            <div className="estado-vazio">
                                <p>Nenhum agendamento para esta data.</p>
                            </div>
                        ) : (
                            <div className="lista-servicos">
                                {agendamentos.map((ag) => {
                                    const horaFmt = formatarHoraSP(ag.inicio);
                                    const cancelado = ag.status === 'cancelado';

                                    return (
                                        <div
                                            key={ag.id}
                                            className={`card-admin ${cancelado ? 'card-cancelado' : ''}`}
                                        >
                                            <div className="card-admin-topo">
                                                <span className="badge-hora">{horaFmt}</span>
                                                <span className={`badge-status ${ag.status}`}>
                                                    {cancelado ? 'Cancelado' : 'Confirmado'}
                                                </span>
                                            </div>

                                            <h4>{ag.cliente_nome}</h4>
                                            <p className="admin-detalhe">
                                                {ag.servico_nome} • R$ {Number(ag.preco).toFixed(2).replace('.', ',')}
                                            </p>
                                            <p className="admin-tel">{ag.cliente_tel}</p>

                                            {!cancelado && (
                                                <div className="admin-acoes">
                                                    <a
                                                        href={linkWhatsAppCliente(
                                                            ag.cliente_tel,
                                                            ag.cliente_nome,
                                                            ag.servico_nome,
                                                            horaFmt
                                                        )}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="btn-mini btn-wpp-mini"
                                                    >
                                                        WhatsApp
                                                    </a>
                                                    <button
                                                        className="btn-mini btn-cancelar-mini"
                                                        onClick={() => cancelarAgendamento(ag.id)}
                                                    >
                                                        Cancelar
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}

                {/* ABA 2: GERENCIAR SERVIÇOS */}
                {aba === 'servicos' && (
                    <>
                        <form className="card-admin form-novo-servico" onSubmit={criarServico}>
                            <h4>Adicionar novo serviço</h4>

                            <div className="campo-form">
                                <label>Nome do procedimento</label>
                                <input
                                    type="text"
                                    placeholder="Ex.: Hidratação Profunda"
                                    value={novoServico.nome}
                                    onChange={(e) => setNovoServico({ ...novoServico, nome: e.target.value })}
                                    required
                                />
                            </div>

                            <div className="campo-form">
                                <label>Descrição curta</label>
                                <input
                                    type="text"
                                    placeholder="Ex.: Tratamento nutritivo com finalização"
                                    value={novoServico.descricao}
                                    onChange={(e) => setNovoServico({ ...novoServico, descricao: e.target.value })}
                                />
                            </div>

                            <div className="admin-resumo-grid">
                                <div className="campo-form">
                                    <label>Preço (R$)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="70.00"
                                        value={novoServico.preco}
                                        onChange={(e) => setNovoServico({ ...novoServico, preco: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="campo-form">
                                    <label>Duração (min)</label>
                                    <input
                                        type="number"
                                        step="15"
                                        value={novoServico.duracao_minutos}
                                        onChange={(e) =>
                                            setNovoServico({ ...novoServico, duracao_minutos: e.target.value })
                                        }
                                        required
                                    />
                                </div>
                            </div>

                            <div className="campo-form">
                                <label>Categoria</label>
                                <input
                                    type="text"
                                    placeholder="Cabelo, Unhas, Sobrancelha..."
                                    value={novoServico.categoria}
                                    onChange={(e) => setNovoServico({ ...novoServico, categoria: e.target.value })}
                                    required
                                />
                            </div>

                            <button type="submit" className="btn-principal">
                                Salvar Serviço
                            </button>
                        </form>

                        <div className="secao-cabecalho">
                            <h3>Serviços cadastrados</h3>
                        </div>

                        <div className="lista-servicos">
                            {servicos.map((s) => (
                                <div key={s.id} className={`card-admin ${!s.ativo ? 'card-cancelado' : ''}`}>
                                    <div className="card-admin-topo">
                                        <span className="card-categoria">{s.categoria}</span>
                                        <button
                                            className="btn-mini"
                                            onClick={() => alternarAtivoServico(s.id)}
                                        >
                                            {s.ativo ? 'Pausar' : 'Ativar'}
                                        </button>
                                    </div>
                                    <h4>{s.nome}</h4>
                                    <p className="admin-detalhe">
                                        R$ {Number(s.preco).toFixed(2).replace('.', ',')} • {s.duracao_minutos} min
                                    </p>
                                </div>
                            ))}
                        </div>
                    </>
                )}

                {/* ABA 3: HORÁRIOS DE FUNCIONAMENTO */}
                {aba === 'horarios' && (
                    <div className="lista-servicos">
                        {horarios.map((h) => (
                            <div key={h.dia_semana} className="card-admin">
                                <div className="card-admin-topo">
                                    <h4>{DIAS_SEMANA[h.dia_semana]}</h4>
                                    <label className="switch-label">
                                        <input
                                            type="checkbox"
                                            checked={h.aberto}
                                            onChange={(e) =>
                                                atualizarCampoHorario(h.dia_semana, 'aberto', e.target.checked)
                                            }
                                        />
                                        <span>{h.aberto ? 'Aberto' : 'Fechado'}</span>
                                    </label>
                                </div>

                                {h.aberto && (
                                    <>
                                        <div className="admin-resumo-grid">
                                            <div className="campo-form">
                                                <label>Abertura</label>
                                                <input
                                                    type="time"
                                                    value={h.hora_abertura?.slice(0, 5) || ''}
                                                    onChange={(e) =>
                                                        atualizarCampoHorario(h.dia_semana, 'hora_abertura', e.target.value)
                                                    }
                                                />
                                            </div>
                                            <div className="campo-form">
                                                <label>Fechamento</label>
                                                <input
                                                    type="time"
                                                    value={h.hora_fechamento?.slice(0, 5) || ''}
                                                    onChange={(e) =>
                                                        atualizarCampoHorario(h.dia_semana, 'hora_fechamento', e.target.value)
                                                    }
                                                />
                                            </div>
                                        </div>

                                        <div className="admin-resumo-grid">
                                            <div className="campo-form">
                                                <label>Início Almoço</label>
                                                <input
                                                    type="time"
                                                    value={h.intervalo_inicio?.slice(0, 5) || ''}
                                                    onChange={(e) =>
                                                        atualizarCampoHorario(
                                                            h.dia_semana,
                                                            'intervalo_inicio',
                                                            e.target.value
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div className="campo-form">
                                                <label>Fim Almoço</label>
                                                <input
                                                    type="time"
                                                    value={h.intervalo_fim?.slice(0, 5) || ''}
                                                    onChange={(e) =>
                                                        atualizarCampoHorario(h.dia_semana, 'intervalo_fim', e.target.value)
                                                    }
                                                />
                                            </div>
                                        </div>
                                    </>
                                )}

                                <button
                                    className="btn-secundario"
                                    onClick={() => salvarHorarioDia(h)}
                                >
                                    Salvar {DIAS_SEMANA[h.dia_semana]}
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}