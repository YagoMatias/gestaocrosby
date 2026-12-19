// ============================================================================
// NOTIFICAÇÃO PUSH PELO NAVEGADOR (Yago, 19/12/2026)
// Para owner, admin e financeiro. Sem app: o HeadCoach na tela de início do
// celular (PWA) recebe os pedidos de autorização (desconto, aumento de limite e
// bonificação) como notificação, mesmo fechado.
//   • permissão ainda não pedida → faixa "Ativar notificações" (o iPhone só deixa
//     pedir com um toque num botão);
//   • permitido → renova o cadastro do aparelho a cada abertura;
//   • iPhone/iPad no Safari, fora da tela de início → ensina a adicionar o ícone
//     (no iPhone o push só funciona pelo ícone da tela de início, iOS 16.4+).
// Service worker: public/sw.js · API: /api/hc/push (services/hcPush.js)
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { BellRinging, X, Spinner, Export } from '@phosphor-icons/react';
import { useAuth } from '../AuthContext';
import { apiJson } from '../../utils/apiAuth';

const PERFIS = ['owner', 'admin', 'user'];
const ADIAR_DIAS = 7;
const CHAVE_ADIADO = 'hc-push-adiado-ate';

const temPush = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const ehIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const naTelaDeInicio = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const adiado = () => Number(localStorage.getItem(CHAVE_ADIADO) || 0) > Date.now();
const adiar = () => localStorage.setItem(CHAVE_ADIADO, String(Date.now() + ADIAR_DIAS * 864e5));

function chaveEmBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const bruto = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

async function cadastrarAparelho() {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const j = await apiJson('/api/hc/push/chave');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(j.data.chave) });
  }
  await apiJson('/api/hc/push/inscrever', { method: 'POST', body: { subscription: sub.toJSON() } });
}

export default function NotificacoesPush() {
  const { user } = useAuth();
  const pode = PERFIS.includes(user?.role);
  const [faixa, setFaixa] = useState(null); // 'ativar' | 'ios' | 'ok' | 'negado' | null
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!pode) return;
    if (temPush()) {
      if (Notification.permission === 'granted') cadastrarAparelho().catch((e) => console.warn('[push] cadastro do aparelho', e));
      else if (Notification.permission === 'default' && !adiado()) setFaixa('ativar');
    } else if (ehIos() && !naTelaDeInicio() && !adiado()) setFaixa('ios');
  }, [pode]);

  const ativar = useCallback(async () => {
    setOcupado(true);
    setErro('');
    try {
      const p = await Notification.requestPermission();
      if (p !== 'granted') {
        setFaixa('negado');
        adiar();
        return;
      }
      await cadastrarAparelho();
      await apiJson('/api/hc/push/teste', { method: 'POST' }).catch(() => {});
      setFaixa('ok');
      setTimeout(() => setFaixa(null), 6000);
    } catch (e) {
      setErro(e.message || 'Não consegui ativar as notificações');
    } finally {
      setOcupado(false);
    }
  }, []);

  const fechar = () => {
    if (faixa === 'ativar' || faixa === 'ios') adiar();
    setFaixa(null);
  };

  if (!pode || !faixa) return null;
  return (
    <div data-push={faixa} className="fixed inset-x-2 bottom-2 z-[90] mx-auto max-w-md rounded-xl border border-indigo-200 bg-white p-3 shadow-2xl sm:left-4 sm:right-auto">
      <div className="flex items-start gap-2.5">
        <BellRinging size={22} weight="fill" className="mt-0.5 shrink-0 text-indigo-600" />
        <div className="min-w-0 flex-1 text-sm text-gray-800">
          {faixa === 'ativar' && (
            <>
              <p className="font-semibold text-[#000638]">Receber os pedidos de autorização no celular?</p>
              <p className="text-xs text-gray-500">Desconto, aumento de limite e bonificação chegam como notificação, mesmo com o HeadCoach fechado.</p>
              {erro && <p className="mt-1 text-xs text-rose-600">{erro}</p>}
              <button type="button" data-ativar-push onClick={ativar} disabled={ocupado} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#000638] px-3 text-xs font-semibold text-white hover:bg-[#000638]/90 disabled:opacity-60">
                {ocupado ? <Spinner size={14} className="animate-spin" /> : <BellRinging size={14} weight="bold" />} Ativar notificações
              </button>
            </>
          )}
          {faixa === 'ios' && (
            <>
              <p className="font-semibold text-[#000638]">Quer receber os pedidos de autorização no iPhone?</p>
              <p className="text-xs text-gray-600">
                No Safari, toque em <Export size={13} className="inline -mt-0.5" /> <b>Compartilhar</b> › <b>Adicionar à Tela de Início</b>. Depois abra o HeadCoach pelo ícone e toque em <b>Ativar notificações</b>. (iOS 16.4 ou mais novo)
              </p>
            </>
          )}
          {faixa === 'ok' && <p className="font-semibold text-emerald-700">Notificações ativadas neste aparelho. ✅</p>}
          {faixa === 'negado' && <p className="text-xs text-gray-600">Notificações bloqueadas. Para ligar depois: Ajustes do celular › Notificações › HeadCoach.</p>}
        </div>
        <button type="button" onClick={fechar} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600" title="Agora não">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
