/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ConfigurationStatusModal.tsx — หน้าตรวจสอบสุขภาพระบบ (เฉพาะโหมดเจ้าหน้าที่)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  เปิดจากปุ่มรูปเกียร์บนแถบหัวเรื่องเมื่ออยู่ในโหมดเจ้าหน้าที่
 *  ใช้เช็คหลัง deploy Worker ใหม่ทุกครั้ง — โดยเฉพาะ 2 อย่างนี้
 *    • ลายเซ็น Webhook (CHANNEL_SECRET) — ถ้ายังไม่ตั้ง ใครก็แอบเพิ่มกลุ่มตัวเอง
 *      เป็นผู้รับแจ้งเตือนได้
 *    • กลุ่มที่รับแจ้งเตือน — ถ้าเป็น 0 แปลว่าแจ้งเตือนที่ส่งออกไปไม่ถึงใครเลย
 *
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import React from 'react';
import { WorkerStatus, NotificationRecipient, NotificationTopic, TOPIC_LABELS, LineQuota } from '../../services/apiService';
import { WORKER_BASE_URL } from '../../constants';
import { ChevronDown, Trash2 } from 'lucide-react';

interface StatusItemProps {
  label: string;
  isOk: boolean;
  okText?: string;
  failText: string;
  /** ยังตัดสินไม่ได้ (เช่น รอ cron ทำงานรอบแรก) — แสดงสีเหลือง ไม่นับเป็นปัญหา */
  pending?: boolean;
}

const StatusItem: React.FC<StatusItemProps> = ({ label, isOk, okText, failText, pending = false }) => {
  const tone = isOk ? 'ok' : pending ? 'pending' : 'fail';
  const styles = {
    ok: { box: 'bg-green-50', icon: '✅', text: 'text-green-700' },
    pending: { box: 'bg-amber-50', icon: '⏳', text: 'text-amber-800' },
    fail: { box: 'bg-red-50', icon: '❌', text: 'text-red-700' },
  }[tone];
  return (
    <li className={`flex items-start justify-between p-4 rounded-lg ${styles.box}`}>
      <div className="flex items-center gap-3">
        <span className="text-xl">{styles.icon}</span>
        <span className="font-bold text-sm text-on-surface">{label}</span>
      </div>
      <p className={`text-xs font-semibold text-right ${styles.text}`}>
        {isOk ? (okText || 'ตั้งค่าเรียบร้อย') : failText}
      </p>
    </li>
  );
};

/**
 * โควตาข้อความ LINE เดือนนี้
 * ⚠️ LINE นับ 1 ข้อความต่อสมาชิก 1 คน — ส่งเข้ากลุ่ม 25 คน 1 ครั้ง = 25 ข้อความ
 *    พอโควตาเหลือน้อยกว่าจำนวนสมาชิก LINE จะไม่ส่งเข้ากลุ่มนั้นเลย (ดูเหมือนบอทหลุดกลุ่ม)
 */
const QuotaCard: React.FC<{ quota: LineQuota; biggestGroup: NotificationRecipient | null }> = ({ quota, biggestGroup }) => {
  const { limit, used, remaining, unlimited, error } = quota;
  const hasLimit = typeof limit === 'number' && typeof used === 'number';
  const percent = hasLimit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const biggestSize = biggestGroup?.memberCount ?? 0;
  const notEnough = hasLimit && typeof remaining === 'number' && biggestSize > 0 && remaining < biggestSize;
  const tone = error ? 'amber' : notEnough || (hasLimit && remaining === 0) ? 'red' : percent >= 80 ? 'amber' : 'green';
  const toneClasses = {
    green: { box: 'bg-green-50 border-green-200', bar: 'bg-green-600', text: 'text-green-800' },
    amber: { box: 'bg-amber-50 border-amber-200', bar: 'bg-amber-500', text: 'text-amber-800' },
    red: { box: 'bg-red-50 border-red-200', bar: 'bg-red-600', text: 'text-red-700' },
  }[tone];

  return (
    <div className={`p-3 rounded-lg border ${toneClasses.box}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-bold text-on-surface">โควตาข้อความ LINE เดือนนี้</h4>
        <span className={`text-xs font-bold ${toneClasses.text}`}>
          {error ? 'อ่านจาก LINE ไม่ได้'
            : unlimited ? `ไม่จำกัด · ใช้ไป ${(used ?? 0).toLocaleString()}`
            : hasLimit ? `ใช้ไป ${used.toLocaleString()} / ${limit.toLocaleString()} · เหลือ ${(remaining ?? 0).toLocaleString()}`
            : 'ไม่ทราบ'}
        </span>
      </div>
      {hasLimit && (
        <div className="h-2 mt-2 rounded-full bg-white/70 overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full ${toneClasses.bar}`} style={{ width: `${percent}%` }} />
        </div>
      )}
      {error && <p className="text-[11px] text-amber-800 mt-1.5">ถาม LINE ไม่สำเร็จ ({error}) — ลองกด "ตรวจสอบใหม่"</p>}
      {notEnough && biggestGroup && (
        <p className="text-[11px] font-semibold text-red-700 mt-2">
          ⚠️ เหลือไม่พอส่งเข้ากลุ่ม "{biggestGroup.name || biggestGroup.id}" ({biggestSize} คน) — แจ้งเตือนจะไปที่ปลายทางสำรอง (ไลน์ส่วนตัว) แทนจนถึงวันที่ 1 ของเดือนหน้า
        </p>
      )}
      <p className="text-[11px] text-on-surface-variant mt-2">
        LINE นับ 1 ข้อความต่อสมาชิก 1 คน — ส่งเข้ากลุ่ม 25 คน 1 ครั้ง = 25 ข้อความ · เริ่มนับใหม่วันที่ 1 ของทุกเดือน
      </p>
    </div>
  );
};

/** เวลาแบบไทยสั้น ๆ เช่น "14 ธ.ค. 06:00 น." */
const formatThaiDateTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' })} ${d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })} น.`;
};

interface StatusCheck {
  label: string;
  isOk: boolean;
  okText?: string;
  failText: string;
  pending?: boolean;
}

/** สถานะสรุปจองห้อง 06:00 น. สำหรับรายการตรวจสอบ */
const dailySummaryCheck = (status: WorkerStatus): StatusCheck => {
  const label = 'สรุปจองห้อง 06:00 น.';
  if (status.roomNotifyMode === 'realtime') {
    return { label, isOk: true, okText: 'ปิดอยู่ — แจ้งเตือนจองห้องส่งทันที (ROOM_NOTIFY_MODE=realtime)', failText: '' };
  }
  const state = status.dailySummary;
  const lastRun = state?.lastRunAt ? new Date(state.lastRunAt).getTime() : NaN;
  // Worker มองไม่เห็นการตั้งค่า Cron Trigger รู้ได้แค่ว่า cron "เคยทำงาน" หรือยัง
  // ก่อนถึง 06:00 น. รอบแรกจึงตัดสินไม่ได้ — แสดงเป็น "รอ" (เหลือง) ไม่ใช่ปัญหา (แดง)
  if (!state || Number.isNaN(lastRun)) {
    return {
      label, isOk: false, pending: true,
      failText: 'รอรอบแรก 06:00 น. — ถ้าตั้ง Cron Trigger "0 23 * * *" แล้ว จะเป็นสีเขียวหลังทำงานครั้งแรก',
    };
  }
  // cron ยิงวันละครั้ง — เกิน 26 ชม. แปลว่าหยุดทำงานไปแล้ว
  if (Date.now() - lastRun > 26 * 60 * 60 * 1000) {
    return {
      label, isOk: false,
      failText: `ไม่ได้ทำงานตั้งแต่ ${formatThaiDateTime(state.lastRunAt)} — ตรวจ Cron Trigger "0 23 * * *" ใน Worker`,
    };
  }
  const result = state.lastResult;
  if (result?.error) {
    return { label, isOk: false, okText: '', failText: `รอบล่าสุดส่งไม่สำเร็จ: ${result.error}` };
  }
  const detail = result?.skipped === 'empty'
    ? 'ไม่มีการจองที่จะถึง จึงไม่ได้ส่ง'
    : `วันนี้ ${result?.todayCount ?? 0} · ที่จะถึง ${result?.upcomingCount ?? 0} · ใหม่ ${result?.newCount ?? 0} รายการ${result?.fallback ? ' (ส่งไปปลายทางสำรอง)' : ''}`;
  return { label, isOk: true, okText: `${formatThaiDateTime(state.lastRunAt)} — ${detail}`, failText: '' };
};

interface ConfigurationStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: WorkerStatus | null;
  error: string | null;
  recipients: NotificationRecipient[] | null;
  isLoading?: boolean;
  onRefresh?: () => void;
  /** ติ๊ก/เอาติ๊กออกว่ากลุ่มนี้รับแจ้งเตือนหัวข้ออะไรบ้าง */
  onChangeTopics?: (id: string, topics: NotificationTopic[]) => Promise<void> | void;
  /** เอากลุ่มออกจากรายการถาวร (ใช้กับกลุ่มที่บอทไม่ได้อยู่แล้ว) */
  onDeleteRecipient?: (id: string) => Promise<void> | void;
}

const TOPIC_ORDER: NotificationTopic[] = ['rooms', 'repairs'];

const ConfigurationStatusModal: React.FC<ConfigurationStatusModalProps> = ({
  isOpen, onClose, status, error, recipients, isLoading = false, onRefresh, onChangeTopics, onDeleteRecipient,
}) => {
  /** id ของกลุ่มที่กำลังบันทึกอยู่ — กันกดรัวจนสถานะสลับไปมา */
  const [savingId, setSavingId] = React.useState<string | null>(null);
  /** id ของกลุ่มที่กดลบไว้ รอกดยืนยันอีกครั้ง — ลบทันทีเลยเสี่ยงกดพลาด */
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [isChecklistOpen, setIsChecklistOpen] = React.useState(false);

  if (!isOpen) return null;

  const removeRecipient = async (id: string) => {
    if (!onDeleteRecipient || savingId) return;
    setSavingId(id);
    try {
      await onDeleteRecipient(id);
      setConfirmDeleteId(null);
    } finally {
      setSavingId(null);
    }
  };

  const toggleTopic = async (recipient: NotificationRecipient, topic: NotificationTopic) => {
    if (!onChangeTopics || savingId) return;
    const current = recipient.topics || [];
    const next = current.includes(topic) ? current.filter(t => t !== topic) : [...current, topic];
    setSavingId(recipient.id);
    try {
      await onChangeTopics(recipient.id, next);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-60 flex justify-center items-center z-50 p-4 animate-fade-in"
      data-no-swipe
      onClick={onClose}
    >
      <div
        className="bg-surface-container-lowest rounded-2xl shadow-xl w-full max-w-lg animate-zoom-in"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 border-b border-outline-variant">
          <h3 className="text-xl font-bold text-primary flex items-center gap-3">
            <span className="text-2xl">⚙️</span>
            <span>ตั้งค่าแจ้งเตือน & สถานะระบบ</span>
          </h3>
        </div>

        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {isLoading && <p className="text-sm text-on-surface-variant text-center py-4">กำลังตรวจสอบ...</p>}
          {error && <StatusItem label="การเชื่อมต่อ Worker" isOk={false} failText={error} />}

          {status?.lineQuota && (
            <QuotaCard
              quota={status.lineQuota}
              biggestGroup={(recipients || [])
                .filter(r => r.active && (r.topics || []).length > 0 && typeof r.memberCount === 'number')
                .sort((a, b) => (b.memberCount ?? 0) - (a.memberCount ?? 0))[0] || null}
            />
          )}

          {recipients && recipients.length === 0 && !isLoading && (
            <div className="p-3 rounded-lg border border-dashed border-outline-variant bg-surface-container-low text-xs text-on-surface-variant">
              ยังไม่มีกลุ่มไหนลงทะเบียนรับแจ้งเตือน — พิมพ์ <strong className="text-on-surface">@ชื่อบอท เปิดแจ้งเตือน</strong> ในกลุ่ม LINE ที่ต้องการ แล้วกด "ตรวจสอบใหม่"
            </div>
          )}

          {recipients && recipients.length > 0 && (
            <div>
              <h4 className="text-sm font-bold text-on-surface mb-1">กลุ่มที่รับแจ้งเตือน</h4>
              <p className="text-[11px] text-on-surface-variant mb-3">
                ติ๊กเลือกว่าแต่ละกลุ่มจะรับแจ้งเตือนเรื่องอะไร — เอาติ๊กออกทั้งหมด = กลุ่มนั้นไม่ได้รับอะไรเลย
                {status?.roomNotifyMode === 'daily' && (
                  <> · <strong className="text-on-surface">จองห้อง</strong> ส่งเป็นสรุปวันละครั้งตอน 06:00 น. · <strong className="text-on-surface">แจ้งซ่อม</strong> ส่งทันที</>
                )}
              </p>
              <ul className="space-y-2">
                {recipients.map(r => (
                  <li
                    key={r.id}
                    className={`p-3 rounded-lg border ${
                      r.active
                        ? 'bg-surface-container-low border-outline-variant'
                        : 'bg-surface-container-low border-dashed border-outline-variant opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-on-surface truncate">
                          {r.name || (r.membership === 'unknown'
                            ? '(อ่านชื่อจาก LINE ไม่ได้ตอนนี้)'
                            : '(อ่านชื่อไม่ได้ — บอทไม่ได้อยู่ในกลุ่มแล้ว)')}
                        </p>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(r.id)}
                          title="คัดลอก Group ID"
                          className="text-[10px] text-outline font-mono truncate hover:text-primary cursor-pointer max-w-full block text-left"
                        >
                          {r.id}
                        </button>
                        {typeof r.memberCount === 'number' && (
                          <p className="text-[11px] text-on-surface-variant mt-0.5">
                            👥 {r.memberCount} คน · ส่ง 1 ครั้ง ≈ {r.memberCount} ข้อความ
                          </p>
                        )}
                      </div>
                      {r.reactivated && (
                        <span className="shrink-0 text-[10px] font-bold px-2 py-1 rounded-full bg-green-50 text-green-700">
                          บอทยังอยู่ — เปิดรับกลับให้แล้ว
                        </span>
                      )}
                      {r.active && r.membership === 'out' && (
                        <span className="shrink-0 text-[10px] font-bold px-2 py-1 rounded-full bg-amber-50 text-amber-800">
                          LINE แจ้งว่าบอทไม่อยู่ในกลุ่ม
                        </span>
                      )}
                      {!r.active && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-surface-container text-on-surface-variant">
                            {r.membership === 'unknown' ? 'หยุดส่งอยู่ — ตรวจกับ LINE ไม่ได้' : 'บอทไม่อยู่ในกลุ่มแล้ว'}
                          </span>
                          {onDeleteRecipient && (
                            confirmDeleteId === r.id ? (
                              <span className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => removeRecipient(r.id)}
                                  disabled={savingId === r.id}
                                  className="text-[10px] font-bold px-2 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                >
                                  {savingId === r.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[10px] font-bold px-2 py-1 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high transition cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(r.id)}
                                title="เอากลุ่มนี้ออกจากรายการ"
                                className="p-1.5 rounded-lg text-outline hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-2.5">
                      {TOPIC_ORDER.map(topic => {
                        const checked = (r.topics || []).includes(topic);
                        return (
                          <label
                            key={topic}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all select-none ${
                              checked
                                ? 'bg-primary-light text-primary border-blue-200'
                                : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant'
                            } ${savingId === r.id ? 'opacity-50' : 'cursor-pointer hover:border-outline'}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={savingId === r.id || !onChangeTopics}
                              onChange={() => toggleTopic(r, topic)}
                              className="w-3.5 h-3.5 accent-primary cursor-pointer"
                            />
                            {TOPIC_LABELS[topic]}
                          </label>
                        );
                      })}
                      {(r.topics || []).length === 0 && (
                        <span className="text-[11px] font-semibold text-outline">ไม่ได้รับแจ้งเตือนอะไรเลย</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          
          {status && (() => {
            // รวมรายการตรวจสอบไว้เป็นข้อมูล เพื่อนับจำนวนที่ยังไม่ผ่านมาสรุปบนหัวข้อ
            const checks: StatusCheck[] = [
              { label: 'การเชื่อมต่อ Worker', isOk: true, okText: 'เชื่อมต่อสำเร็จ', failText: '' },
              { label: 'LINE Access Token', isOk: status.lineApiToken, failText: 'ไม่ได้ตั้งค่าใน Worker' },
              {
                label: 'ลายเซ็น Webhook (CHANNEL_SECRET)',
                isOk: status.channelSecretSet,
                okText: 'ตรวจลายเซ็นแล้ว',
                failText: 'ยังไม่ตั้งค่า — คนนอกแอบเพิ่มกลุ่มรับแจ้งเตือนได้',
              },
              {
                label: 'กลุ่มที่รับแจ้งเตือน',
                isOk: (status.recipientCount ?? 0) > 0,
                okText: `${status.recipientCount} กลุ่ม`,
                failText: 'ไม่มีกลุ่มไหนรับแจ้งเตือนเลย',
              },
              // แยกตามหัวข้อ — หัวข้อไหนเป็น 0 แจ้งเตือนเรื่องนั้นไปตกที่ปลายทางสำรองแทนกลุ่ม
              ...(status.topicCounts ? [
                {
                  label: 'กลุ่มรับแจ้งเตือนจองห้อง',
                  isOk: status.topicCounts.rooms > 0,
                  okText: `${status.topicCounts.rooms} กลุ่ม`,
                  failText: status.recipientIdSet
                    ? 'ไม่มีกลุ่มรับ — แจ้งเตือนจะไปที่ RECIPIENT_ID (ไลน์ส่วนตัว) แทน'
                    : 'ไม่มีกลุ่มรับ — แจ้งเตือนจองห้องไม่ถึงใคร',
                },
                {
                  label: 'กลุ่มรับแจ้งเตือนแจ้งซ่อม',
                  isOk: status.topicCounts.repairs > 0,
                  okText: `${status.topicCounts.repairs} กลุ่ม`,
                  failText: status.repairGroupIdSet
                    ? 'ไม่มีกลุ่มรับ — แจ้งเตือนจะไปที่ REPAIR_GROUP_ID แทน'
                    : 'ไม่มีกลุ่มรับ — แจ้งเตือนแจ้งซ่อมไม่ถึงใคร',
                },
              ] : []),
              // Worker ก่อน v3.2 ไม่มีสรุป 06:00 น. (ไม่ส่ง roomNotifyMode มา) — ไม่ต้องแสดง
              ...(status.roomNotifyMode ? [dailySummaryCheck(status)] : []),
              { label: 'LINE Recipient ID', isOk: status.recipientIdSet, failText: 'ไม่ได้ตั้งค่า ID ผู้รับใน Worker' },
              { label: 'LINE กลุ่มแจ้งซ่อม', isOk: status.repairGroupIdSet, failText: 'ไม่ได้ตั้งค่า REPAIR_GROUP_ID ใน Worker' },
              { label: 'ฐานข้อมูลห้องประชุม', isOk: status.roomKvBinding, failText: 'ไม่ได้ผูก KV Namespace' },
              { label: 'ฐานข้อมูลอุปกรณ์', isOk: status.equipmentKvBinding, failText: 'ไม่ได้ผูก KV Namespace' },
              { label: 'ฐานข้อมูลแจ้งซ่อม', isOk: status.repairKvBinding, failText: 'ไม่ได้ผูก KV Namespace' },
            ];
            const failed = checks.filter(c => !c.isOk && !c.pending).length;
            const pendingCount = checks.filter(c => !c.isOk && c.pending).length;
            const expanded = isChecklistOpen || failed > 0;   // มีอะไรผิดให้เห็นทันที ไม่ต้องกดหา

            return (
              <div className="pt-4 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setIsChecklistOpen(open => !open)}
                  aria-expanded={expanded}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-lg bg-surface-container-low border border-outline-variant hover:border-outline transition cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-bold text-sm text-on-surface">
                    <span>{failed > 0 ? '❌' : '✅'}</span>
                    สถานะการตั้งค่าระบบ
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className={`text-xs font-bold ${failed > 0 ? 'text-red-700' : 'text-green-700'}`}>
                      {failed > 0 ? `มีปัญหา ${failed} รายการ`
                        : pendingCount > 0 ? `ปกติ ${checks.length - pendingCount} · รอตรวจ ${pendingCount} รายการ`
                        : `ปกติทั้งหมด ${checks.length} รายการ`}
                    </span>
                    <ChevronDown className={`w-4 h-4 text-outline transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </span>
                </button>

                {expanded && (
                  <ul className="space-y-2 mt-2 animate-fade-in">
                    {checks.map(check => (
                      <StatusItem
                        key={check.label}
                        label={check.label}
                        isOk={check.isOk}
                        okText={check.okText}
                        failText={check.failText}
                        pending={check.pending}
                      />
                    ))}
                  </ul>
                )}
              </div>
            );
          })()}

          <div className="pt-4 border-t border-outline-variant mt-4">
            <h4 className="text-sm font-bold text-on-surface mb-3">คำแนะนำเพิ่มเติม</h4>
            <div className="text-xs text-on-surface bg-surface-container-low p-4 rounded-lg space-y-2 border border-outline-variant">
                <p>• หากการตั้งค่าทั้งหมดถูกต้อง (✅) แต่ยังไม่ได้รับการแจ้งเตือน กรุณาตรวจสอบว่ากลุ่มไลน์ของคุณได้ <strong className="text-red-600">"เชิญ"</strong> บัญชี LINE Official Account ที่ชื่อว่า <strong>TCC Notify</strong> เข้ากลุ่ม และ <strong className="text-red-600">"ยังไม่ได้เตะบอทออก"</strong> (ระบบเก็บเฉพาะกลุ่มเป็นผู้รับแจ้งเตือน ไม่รองรับการแอดเพื่อนแบบส่วนตัวแล้ว)</p>
                <p>• ถ้าแจ้งเตือนไม่เข้ากลุ่ม <strong>ทั้งที่บอทยังอยู่ในกลุ่ม</strong> (หรือเผลอลบกลุ่มออกจากรายการ) ให้พิมพ์ <strong className="text-primary">@ชื่อบอท เปิดแจ้งเตือน</strong> ในกลุ่มนั้น ระบบจะเพิ่มกลับให้เอง ไม่ต้องเตะบอทออก — พิมพ์ <strong>@ชื่อบอท สถานะแจ้งเตือน</strong> เพื่อดูว่ากลุ่มรับเรื่องอะไรอยู่</p>
                <p>• ตรวจสอบให้แน่ใจว่า `WORKER_BASE_URL` ในโค้ด (<code className="bg-surface-container-high p-1 rounded text-red-700 text-[10px]">{WORKER_BASE_URL}</code>) ตรงกับ URL ที่แสดงในหน้า Cloudflare Worker ทุกตัวอักษร</p>
            </div>
          </div>

        </div>

        <div className="p-4 bg-surface-container-low border-t border-outline-variant flex justify-end items-center gap-2 rounded-b-2xl">
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="px-4 py-2 bg-surface-container text-on-surface rounded-lg text-sm font-semibold hover:bg-surface-container-high transition disabled:opacity-50"
            >
              ตรวจสอบใหม่
            </button>
          )}
          <button
            onClick={onClose}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition"
          >
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfigurationStatusModal;