import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import Tesseract from 'tesseract.js';
import { Camera, Upload, Save, Trash2, Search, RefreshCw, Download, CheckCircle2, AlertTriangle } from 'lucide-react';

const STORAGE_KEY = 'inventario_ocr_registros_v1';

const EMPTY_FORM = {
  id: '',
  fecha: '',
  foto: '',
  texto_ocr: '',
  nombre_equipo: '',
  marca: '',
  modelo: '',
  serie: '',
  mac: '',
  ubicacion: '',
  observacion: '',
  validado: false,
};

function uid() {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

function nowLabel() {
  return new Date().toLocaleString('es-EC');
}

function normalizeText(text) {
  return (text || '')
    .replace(/\u0000/g, '')
    .replace(/[\t]+/g, ' ')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractByLabels(text, labels) {
  const pattern = labels.map(escapeRegExp).join('|');
  const regex = new RegExp(`(?:${pattern})\\s*[:#-]?\\s*([^\\n]+)`, 'i');
  const match = text.match(regex);
  return match?.[1]?.trim() || '';
}

function extractMac(text) {
  const match = text.match(/(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/);
  return match ? match[0].toUpperCase() : '';
}

function extractBrand(text) {
  const brands = ['Dell', 'HP', 'Lenovo', 'Cisco', 'Ruijie', 'Reyee', 'SonicWall', 'Fortinet', 'Mikrotik', 'Ubiquiti', 'Zebra', 'Epson', 'LG', 'Alcatel', 'Sangoma', 'Ruckus', 'Huawei', 'TP-Link'];
  const found = brands.find((brand) => new RegExp(brand, 'i').test(text));
  return found || '';
}

function extractModel(text) {
  const labelled = extractByLabels(text, ['Model', 'Modelo', 'Type', 'Product', 'Product Name']);
  if (labelled) return labelled;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((line) => /(Dell|HP|Lenovo|Cisco|Ruijie|Reyee|SonicWall|Fortinet|Mikrotik|Ubiquiti|Zebra|Epson|LG|Alcatel|Sangoma|Ruckus|Huawei|TP-Link)/i.test(line)) || '';
}

function extractSerial(text) {
  const labelled = extractByLabels(text, ['S/N', 'SN', 'Serial', 'Serial Number', 'Service Tag']);
  if (labelled) return labelled;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((line) => /[A-Z0-9-]{6,}/i.test(line) && !/MAC|MODEL|FCC|INPUT|OUTPUT|WLAN|LAN/i.test(line)) || '';
}

function inferName(brand, model, serial) {
  return [brand, model].filter(Boolean).join(' ') || (serial ? `Equipo ${serial}` : '');
}

function parseFields(rawText) {
  const text = normalizeText(rawText);
  const marca = extractBrand(text);
  const modelo = extractModel(text);
  const serie = extractSerial(text);
  const mac = extractMac(text);

  return {
    texto_ocr: text,
    marca,
    modelo,
    serie,
    mac,
    nombre_equipo: inferName(marca, modelo, serie),
    ubicacion: '',
    observacion: '',
    validado: false,
  };
}

function App() {
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [query, setQuery] = useState('');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const fileRef = useRef(null);
  const cameraRef = useRef(null);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        setRecords(JSON.parse(saved));
      } catch {
        setRecords([]);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }, [records]);

  const stats = useMemo(() => {
    const total = records.length;
    const validados = records.filter((r) => r.validado).length;
    return { total, validados, pendientes: total - validados };
  }, [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => [r.nombre_equipo, r.marca, r.modelo, r.serie, r.mac, r.ubicacion, r.observacion].join(' ').toLowerCase().includes(q));
  }, [records, query]);

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setProcessing(false);
    setProgress(0);
    if (fileRef.current) fileRef.current.value = '';
    if (cameraRef.current) cameraRef.current.value = '';
  }

  async function handleImage(file) {
    if (!file) return;
    const imageUrl = URL.createObjectURL(file);
    setForm((prev) => ({ ...prev, foto: imageUrl, id: prev.id || uid(), fecha: prev.fecha || nowLabel() }));
    setProcessing(true);
    setProgress(2);

    try {
      const result = await Tesseract.recognize(file, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setProgress(Math.round(m.progress * 100));
          }
        },
      });
      const parsed = parseFields(result.data.text);
      setForm((prev) => ({ ...prev, ...parsed, foto: imageUrl }));
    } catch (error) {
      setForm((prev) => ({
        ...prev,
        texto_ocr: 'No se pudo leer el texto de la imagen.',
        observacion: `Error OCR: ${error?.message || 'desconocido'}`,
      }));
    } finally {
      setProcessing(false);
    }
  }

  function saveRecord() {
    const payload = {
      ...form,
      id: form.id || uid(),
      fecha: form.fecha || nowLabel(),
    };
    if (!payload.foto && !payload.texto_ocr && !payload.nombre_equipo && !payload.serie) return;
    setRecords((prev) => {
      const exists = prev.some((r) => r.id === payload.id);
      if (exists) return prev.map((r) => (r.id === payload.id ? payload : r));
      return [payload, ...prev];
    });
    resetForm();
  }

  function editRecord(record) {
    setForm(record);
  }

  function deleteRecord(id) {
    setRecords((prev) => prev.filter((r) => r.id !== id));
  }

  function exportCsv() {
    if (!records.length) return;
    const headers = ['ID', 'FECHA', 'NOMBRE_EQUIPO', 'MARCA', 'MODELO', 'SERIE', 'MAC', 'UBICACION', 'OBSERVACION', 'VALIDADO', 'TEXTO_OCR'];
    const rows = records.map((r) => [
      r.id,
      r.fecha,
      r.nombre_equipo,
      r.marca,
      r.modelo,
      r.serie,
      r.mac,
      r.ubicacion,
      r.observacion,
      r.validado ? 'SI' : 'NO',
      (r.texto_ocr || '').replace(/\n/g, ' '),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'inventario_ocr.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page">
      <div className="container">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="hero">
          <div className="hero-main card">
            <div className="eyebrow">Inventario móvil</div>
            <h1>Captura equipos desde el teléfono y arma tu tabla con OCR</h1>
            <p>
              Sube una foto de la etiqueta, revisa la lectura y guarda el inventario. Esta versión funciona localmente en el navegador y es ideal para publicar gratis en Vercel o Netlify.
            </p>
            <div className="badges">
              <span>React + Vite</span>
              <span>Tesseract OCR</span>
              <span>Exportación CSV</span>
              <span>Tabla editable</span>
            </div>
          </div>
          <div className="stats">
            <div className="card stat"><small>Total</small><strong>{stats.total}</strong></div>
            <div className="card stat"><small>Validados</small><strong>{stats.validados}</strong></div>
            <div className="card stat"><small>Pendientes</small><strong>{stats.pendientes}</strong></div>
          </div>
        </motion.div>

        <div className="layout">
          <section className="card form-card">
            <div className="section-title">Captura y lectura</div>
            <div className="actions-row">
              <input ref={cameraRef} className="hidden" type="file" accept="image/*" capture="environment" onChange={(e) => handleImage(e.target.files?.[0])} />
              <input ref={fileRef} className="hidden" type="file" accept="image/*" onChange={(e) => handleImage(e.target.files?.[0])} />
              <button className="btn" onClick={() => cameraRef.current?.click()}><Camera size={16} /> Tomar foto</button>
              <button className="btn btn-light" onClick={() => fileRef.current?.click()}><Upload size={16} /> Subir imagen</button>
              <button className="btn btn-light" onClick={resetForm}><RefreshCw size={16} /> Limpiar</button>
            </div>

            {processing && (
              <div className="progress-wrap">
                <div className="progress-label"><span>Procesando OCR...</span><span>{progress}%</span></div>
                <div className="progress"><div className="progress-bar" style={{ width: `${progress}%` }} /></div>
              </div>
            )}

            <div className="preview">
              {form.foto ? <img src={form.foto} alt="captura" /> : <div className="placeholder">Aquí aparecerá la foto del equipo</div>}
            </div>

            <div className="grid two">
              <Field label="Nombre del equipo" value={form.nombre_equipo} onChange={(v) => updateField('nombre_equipo', v)} />
              <Field label="Marca" value={form.marca} onChange={(v) => updateField('marca', v)} />
              <Field label="Modelo" value={form.modelo} onChange={(v) => updateField('modelo', v)} />
              <Field label="Serie" value={form.serie} onChange={(v) => updateField('serie', v)} />
              <Field label="MAC" value={form.mac} onChange={(v) => updateField('mac', v)} />
              <Field label="Ubicación" value={form.ubicacion} onChange={(v) => updateField('ubicacion', v)} />
            </div>

            <Area label="Texto OCR detectado" value={form.texto_ocr} onChange={(v) => updateField('texto_ocr', v)} />
            <Area label="Observación" value={form.observacion} onChange={(v) => updateField('observacion', v)} />

            <div className="actions-row">
              <button className="btn" onClick={saveRecord}><Save size={16} /> Guardar registro</button>
              <button className="btn btn-light" onClick={() => updateField('validado', !form.validado)}>
                {form.validado ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                {form.validado ? 'Validado' : 'Marcar validado'}
              </button>
            </div>
          </section>

          <section className="card table-card">
            <div className="table-header">
              <div className="section-title">Tabla de inventario</div>
              <div className="table-tools">
                <div className="search-box">
                  <Search size={16} />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por serie, modelo, MAC..." />
                </div>
                <button className="btn btn-light" onClick={exportCsv}><Download size={16} /> Exportar CSV</button>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Estado</th>
                    <th>Equipo</th>
                    <th>Marca</th>
                    <th>Modelo</th>
                    <th>Serie</th>
                    <th>MAC</th>
                    <th>Ubicación</th>
                    <th>Fecha</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length ? filtered.map((record) => (
                    <tr key={record.id}>
                      <td>{record.validado ? <span className="pill ok">Validado</span> : <span className="pill pending">Pendiente</span>}</td>
                      <td>{record.nombre_equipo || '-'}</td>
                      <td>{record.marca || '-'}</td>
                      <td>{record.modelo || '-'}</td>
                      <td>{record.serie || '-'}</td>
                      <td>{record.mac || '-'}</td>
                      <td>{record.ubicacion || '-'}</td>
                      <td>{record.fecha || '-'}</td>
                      <td>
                        <div className="row-actions">
                          <button className="mini-btn" onClick={() => editRecord(record)}>Editar</button>
                          <button className="mini-btn danger" onClick={() => deleteRecord(record.id)}><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan="9" className="empty">No hay registros todavía.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Area({ label, value, onChange }) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={5} />
    </label>
  );
}

export default App;
