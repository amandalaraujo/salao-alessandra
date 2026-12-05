import express from 'express';
import cors from 'cors';
import { pool } from './db.js';

const app = express();
app.use(cors());
app.use(express.json());

// Auxiliar: converte "09:30:00" -> 570 minutos
const timeToMinutes = (timeStr) => {
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
};

// Auxiliar: converte 570 minutos -> "09:30"
const minutesToTime = (mins) => {
    const h = String(Math.floor(mins / 60)).padStart(2, '0');
    const m = String(mins % 60).padStart(2, '0');
    return `${h}:${m}`;
};

// 1. Listar serviços ativos para o catálogo
app.get('/servicos', async (req, res) => {
    try {
        const { rows } = await pool.query(
            'SELECT * FROM servicos WHERE ativo = TRUE ORDER BY categoria, nome'
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar serviços', detalhe: err.message });
    }
});

// 2. Calcular horários disponíveis para uma data e serviço específicos
// Exemplo: GET /horarios-disponiveis?data=2026-12-02&servicoId=1
app.get('/horarios-disponiveis', async (req, res) => {
    const { data, servicoId } = req.query;

    if (!data || !servicoId) {
        return res.status(400).json({ erro: 'Informe data (YYYY-MM-DD) e servicoId.' });
    }

    try {
        // Busca duração do serviço
        const servicoRes = await pool.query(
            'SELECT duracao_minutos FROM servicos WHERE id = $1 AND ativo = TRUE',
            [servicoId]
        );
        if (servicoRes.rowCount === 0) {
            return res.status(404).json({ erro: 'Serviço não encontrado.' });
        }
        const duracao = servicoRes.rows[0].duracao_minutos;

        // Descobre o dia da semana (0 = Domingo ... 6 = Sábado) no fuso -03:00
        const diaSemana = new Date(`${data}T12:00:00-03:00`).getDay();

        const horarioRes = await pool.query(
            'SELECT * FROM horarios_funcionamento WHERE dia_semana = $1',
            [diaSemana]
        );
        const expediente = horarioRes.rows[0];

        if (!expediente || !expediente.aberto) {
            return res.json([]); // Salão fechado neste dia
        }

        // Busca agendamentos confirmados nesse dia
        const inicioDia = `${data}T00:00:00-03:00`;
        const fimDia = `${data}T23:59:59-03:00`;
        const agendamentosRes = await pool.query(
            `SELECT inicio, fim FROM agendamentos
       WHERE status = 'confirmado' AND inicio >= $1 AND inicio <= $2`,
            [inicioDia, fimDia]
        );

        const aberturaMin = timeToMinutes(expediente.hora_abertura);
        const fechamentoMin = timeToMinutes(expediente.hora_fechamento);
        const almocoInicioMin = expediente.intervalo_inicio
            ? timeToMinutes(expediente.intervalo_inicio)
            : null;
        const almocoFimMin = expediente.intervalo_fim
            ? timeToMinutes(expediente.intervalo_fim)
            : null;

        const slotsLivres = [];
        const passoMinutos = 30; // Grade de opções de 30 em 30 min
        const agoraMs = Date.now();

        for (let min = aberturaMin; min + duracao <= fechamentoMin; min += passoMinutos) {
            const fimMin = min + duracao;

            // Pula horário de almoço/intervalo
            if (almocoInicioMin !== null && almocoFimMin !== null) {
                if (min < almocoFimMin && fimMin > almocoInicioMin) continue;
            }

            const horarioFormatado = minutesToTime(min);
            const slotInicioMs = new Date(`${data}T${horarioFormatado}:00-03:00`).getTime();
            const slotFimMs = slotInicioMs + duracao * 60 * 1000;

            // Ignora horários que já passaram se a data for hoje
            if (slotInicioMs <= agoraMs) continue;

            // Verifica conflito com agendamentos já existentes
            const temConflito = agendamentosRes.rows.some((ag) => {
                const agInicio = new Date(ag.inicio).getTime();
                const agFim = new Date(ag.fim).getTime();
                return slotInicioMs < agFim && slotFimMs > agInicio;
            });

            if (!temConflito) {
                slotsLivres.push(horarioFormatado);
            }
        }

        res.json(slotsLivres);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao calcular horários', detalhe: err.message });
    }
});

// 3. Criar novo agendamento
app.post('/agendamentos', async (req, res) => {
    const { servico_id, cliente_nome, cliente_tel, data, horario } = req.body;

    if (!servico_id || !cliente_nome || !cliente_tel || !data || !horario) {
        return res.status(400).json({ erro: 'Preencha todos os campos obrigatórios.' });
    }

    try {
        const servicoRes = await pool.query(
            'SELECT nome, preco, duracao_minutos FROM servicos WHERE id = $1 AND ativo = TRUE',
            [servico_id]
        );
        if (servicoRes.rowCount === 0) {
            return res.status(404).json({ erro: 'Serviço inválido.' });
        }

        const servico = servicoRes.rows[0];
        const inicio = new Date(`${data}T${horario}:00-03:00`);
        const fim = new Date(inicio.getTime() + servico.duracao_minutos * 60 * 1000);

        // Garante que ninguém reservou esse horário (verificação em milisegundos)
        const conflito = await pool.query(
            `SELECT 1 FROM agendamentos
       WHERE status = 'confirmado' AND inicio < $1 AND fim > $2`,
            [fim.toISOString(), inicio.toISOString()]
        );

        if (conflito.rowCount > 0) {
            return res.status(409).json({ erro: 'Este horário acabou de ser ocupado. Escolha outro.' });
        }

        const insertRes = await pool.query(
            `INSERT INTO agendamentos (servico_id, cliente_nome, cliente_tel, inicio, fim)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
            [servico_id, cliente_nome.trim(), cliente_tel.trim(), inicio.toISOString(), fim.toISOString()]
        );

        res.status(201).json({
            agendamento: insertRes.rows[0],
            servico_nome: servico.nome,
            preco: servico.preco,
        });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao salvar agendamento', detalhe: err.message });
    }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`API rodando em http://localhost:${PORT}`);
});

//=== PAINEL ADM //===

// Middleware simples de autenticação do painel
const verificarAdmin = (req, res, next) => {
    const pin = req.headers['x-admin-pin'];
    if (!pin || pin !== process.env.ADMIN_PIN) {
        return res.status(401).json({ erro: 'PIN inválido ou não autorizado.' });
    }
    next();
};

// Validar PIN na tela de login
app.post('/admin/login', (req, res) => {
    const { pin } = req.body;
    if (pin === process.env.ADMIN_PIN) {
        return res.json({ autorizado: true });
    }
    return res.status(401).json({ erro: 'PIN incorreto.' });
});

// Listar agendamentos de uma data específica
app.get('/admin/agendamentos', verificarAdmin, async (req, res) => {
    const { data } = req.query; // YYYY-MM-DD
    if (!data) return res.status(400).json({ erro: 'Informe a data.' });

    try {
        const inicioDia = `${data}T00:00:00-03:00`;
        const fimDia = `${data}T23:59:59-03:00`;

        const { rows } = await pool.query(
            `SELECT 
         a.id, a.cliente_nome, a.cliente_tel, a.inicio, a.fim, a.status,
         s.nome AS servico_nome, s.preco, s.duracao_minutos
       FROM agendamentos a
       JOIN servicos s ON s.id = a.servico_id
       WHERE a.inicio >= $1 AND a.inicio <= $2
       ORDER BY a.inicio ASC`,
            [inicioDia, fimDia]
        );

        res.json(rows);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao listar agenda', detalhe: err.message });
    }
});

// Cancelar um agendamento (libera o horário automaticamente)
app.patch('/admin/agendamentos/:id/cancelar', verificarAdmin, async (req, res) => {
    try {
        const { rowCount } = await pool.query(
            `UPDATE agendamentos SET status = 'cancelado' WHERE id = $1`,
            [req.params.id]
        );
        if (rowCount === 0) return res.status(404).json({ erro: 'Agendamento não encontrado.' });
        res.json({ sucesso: true });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao cancelar', detalhe: err.message });
    }
});

// Listar TODOS os serviços (ativos e inativos)
app.get('/admin/servicos', verificarAdmin, async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM servicos ORDER BY categoria, nome');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar serviços', detalhe: err.message });
    }
});

// Cadastrar novo serviço
app.post('/admin/servicos', verificarAdmin, async (req, res) => {
    const { nome, descricao, preco, duracao_minutos, categoria } = req.body;
    if (!nome || !preco || !duracao_minutos || !categoria) {
        return res.status(400).json({ erro: 'Preencha nome, preço, duração e categoria.' });
    }

    try {
        const { rows } = await pool.query(
            `INSERT INTO servicos (nome, descricao, preco, duracao_minutos, categoria)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
            [nome.trim(), descricao?.trim() || '', Number(preco), Number(duracao_minutos), categoria.trim()]
        );
        res.status(201).json(rows[0]);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao criar serviço', detalhe: err.message });
    }
});

// Ativar ou pausar serviço
app.patch('/admin/servicos/:id/ativo', verificarAdmin, async (req, res) => {
    try {
        const { rows } = await pool.query(
            `UPDATE servicos SET ativo = NOT ativo WHERE id = $1 RETURNING *`,
            [req.params.id]
        );
        if (rows.length === 0) return res.status(404).json({ erro: 'Serviço não encontrado.' });
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao atualizar serviço', detalhe: err.message });
    }
});

// Buscar grade semanal de funcionamento
app.get('/admin/horarios', verificarAdmin, async (req, res) => {
    try {
        const { rows } = await pool.query(
            'SELECT * FROM horarios_funcionamento ORDER BY dia_semana ASC'
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar expediente', detalhe: err.message });
    }
});

// Atualizar um dia da semana
app.put('/admin/horarios/:dia_semana', verificarAdmin, async (req, res) => {
    const { aberto, hora_abertura, hora_fechamento, intervalo_inicio, intervalo_fim } = req.body;
    try {
        const { rows } = await pool.query(
            `UPDATE horarios_funcionamento
       SET aberto = $1,
           hora_abertura = $2,
           hora_fechamento = $3,
           intervalo_inicio = $4,
           intervalo_fim = $5
       WHERE dia_semana = $6
       RETURNING *`,
            [
                Boolean(aberto),
                hora_abertura,
                hora_fechamento,
                intervalo_inicio || null,
                intervalo_fim || null,
                req.params.dia_semana,
            ]
        );
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao salvar expediente', detalhe: err.message });
    }
});