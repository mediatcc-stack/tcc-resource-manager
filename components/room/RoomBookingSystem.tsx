

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { RoomPage, Booking, Room } from '../../types';
import { ROOMS, APP_URL } from '../../constants';
import HomePage from './HomePage';
import BookingForm from './BookingForm';
import MyBookingsPage from './MyBookingsPage';
import StatisticsPage from './StatisticsPage';
import { fetchData, saveData } from '../../services/apiService';
import { sendLineNotification, NotifyResult } from '../../services/notificationService';
import { addMyBookingId, getMyBookingIds } from '../../services/myBookingsStorage';
import { v4 as uuidv4 } from 'uuid';
import LoadingSpinner from '../shared/LoadingSpinner';
import Button from '../shared/Button';
import SystemToolbar from '../shared/SystemToolbar';
import { useSystemPage, useSwipeNavigation } from '../../hooks/useSwipeNavigation';
import { Home, ClipboardList, BarChart3, CalendarPlus } from 'lucide-react';

const timeToMinutes = (timeStr: string): number => {
    if (!timeStr || !timeStr.includes(':')) return 0;
    const [hours, minutes] = timeStr.split(':').map(Number);
    return (hours * 60) + (minutes || 0);
};

interface RoomBookingSystemProps {
  showToast: (message: string, type: 'success' | 'error') => void;
  isAdmin: boolean;
}

const RoomBookingSystem: React.FC<RoomBookingSystemProps> = ({ showToast, isAdmin }) => {
  // แท็บที่เปิดอยู่เก็บไว้ที่ SwipeNavigationProvider เพื่อให้ปัดข้ามระบบได้ต่อเนื่อง
  // (หน้า 'booking' เป็นฟอร์ม ไม่อยู่ในลำดับการปัด — ระบบจะปิดการปัดให้เอง)
  const [currentPage, setCurrentPage] = useSystemPage<RoomPage>('/room', 'home');
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'error' | 'syncing'>('connected');
  const [myBookingIds, setMyBookingIds] = useState<string[]>(() => getMyBookingIds());

  const pollTimer = useRef<number | null>(null);

  const { showSwipeHint } = useSwipeNavigation();

  // ออกจากหน้าฟอร์ม (กดแท็บหรือปัด) ต้องล้างรายการที่กำลังแก้ไขทิ้ง กันข้อมูลค้าง
  useEffect(() => {
    if (currentPage !== 'booking') setEditingBooking(null);
  }, [currentPage]);

  const fetchBookings = useCallback(async (isBackground = false) => {
    if (!isBackground) {
        setIsLoading(true);
        setError(null);
    } else {
        setIsSyncing(true);
        setConnectionStatus('syncing');
    }
    
    try {
      const data = await fetchData('rooms') as Booking[];
      
      const now = new Date();
      // Use local date parts to construct YYYY-MM-DD to avoid timezone issues with toISOString()
      const todayStr = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`;
      const currentTimeInMinutes = now.getHours() * 60 + now.getMinutes();
      let hasChanges = false;

      const processedData = data.map(b => {
        if (b.status === 'จองแล้ว') {
            const isPastDate = b.date < todayStr;
            const isTodayAndPastTime = b.date === todayStr && currentTimeInMinutes > timeToMinutes(b.endTime);

            if (isPastDate || isTodayAndPastTime) {
                hasChanges = true;
                return { ...b, status: 'หมดเวลา' as const };
            }
        }
        return b;
      });
      
      setBookings(processedData);

      // Persist status changes to ensure consistency across all users.
      if (hasChanges && !isBackground) { // Only save on foreground fetches to prevent loops/spam
        saveData('rooms', processedData, data)
            .then(() => {
                console.log("System: Automatically updated status for expired bookings.");
            })
            .catch(err => {
                console.error("System: Failed to save updated statuses for expired bookings:", err);
            });
      }

      setLastUpdated(new Date());
      setError(null);
      setConnectionStatus('connected');
    } catch (err: any) {
      const errorMessage = err.message || 'เกิดข้อผิดพลาดในการดึงข้อมูล';
      setConnectionStatus('error');
      if (!isBackground) {
        setError(errorMessage);
        showToast(errorMessage, 'error');
      } else {
        console.warn('Background sync failed:', errorMessage);
      }
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  }, [showToast]);

  useEffect(() => {
    const startPolling = () => {
        if (pollTimer.current) clearInterval(pollTimer.current);
        pollTimer.current = window.setInterval(() => {
            if (!document.hidden) {
                fetchBookings(true);
            }
        }, 30000);
    };

    const handleVisibilityChange = () => {
        if (document.hidden) {
            if (pollTimer.current) {
                clearInterval(pollTimer.current);
                pollTimer.current = null;
            }
        } else {
            fetchBookings(true);
            startPolling();
        }
    };

    fetchBookings();
    startPolling();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
        if (pollTimer.current) clearInterval(pollTimer.current);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchBookings]);

  const updateBookingList = async (newList: Booking[]): Promise<boolean> => {
    try {
      // ส่ง bookings (ก่อนแก้) ไปด้วย เผื่อมีคนบันทึกแทรก จะได้รวมข้อมูลแทนที่จะทับของเขาหาย
      const saved = await saveData('rooms', newList, bookings);
      setBookings(saved);
      setLastUpdated(new Date());
      fetchBookings(true);
      return true;
    } catch (error: any) {
      showToast(`อัปเดตข้อมูลไม่สำเร็จ: ${error.message}`, 'error');
      fetchBookings(true);
      return false;
    }
  };

  const handleBookingUpdate = useCallback(async (original: Booking, formData: any, selectedRoomIds: number[]) => {
    setIsLoading(true);
    try {
      let newList = bookings.filter(b => original.groupId ? b.groupId !== original.groupId : b.id !== original.id);
      const newBookings: Booking[] = [];
      const hasMultiple = selectedRoomIds.length > 1 || formData.isMultiDay;
      const groupId = hasMultiple ? (original.groupId || uuidv4()) : undefined;
      const firstDate = new Date(formData.date);
      const lastDate = formData.isMultiDay ? new Date(formData.endDate) : new Date(firstDate);

      for (const rid of selectedRoomIds) {
        const rName = ROOMS.find(r => r.id === rid)?.name || original.roomName;
        for (let d = new Date(firstDate); d <= lastDate; d.setDate(d.getDate() + 1)) {
          newBookings.push({
            ...formData,
            id: uuidv4(),
            roomName: rName,
            date: d.toISOString().split('T')[0],
            groupId,
            status: 'จองแล้ว',
            createdAt: original.createdAt,
          });
        }
      }

      const success = await updateBookingList([...newList, ...newBookings]);
      if (success) {
        showToast('แก้ไขข้อมูลการจองเรียบร้อยแล้ว', 'success');
        setCurrentPage('home');
        setEditingBooking(null);
      }
    } catch (e: any) {
      showToast('เกิดข้อผิดพลาดในการแก้ไข', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [bookings, showToast]);

  const handleCancelBooking = useCallback(async (id: string) => {
    const updated = bookings.map(b => b.id === id ? { ...b, status: 'ยกเลิก' as const } : b);
    if (await updateBookingList(updated)) {
      showToast('ยกเลิกรายการจองแล้ว', 'success');
    }
  }, [bookings, showToast]);

  const handleCancelBookingGroup = useCallback(async (groupId: string) => {
    const updated = bookings.map(b => b.groupId === groupId ? { ...b, status: 'ยกเลิก' as const } : b);
    if (await updateBookingList(updated)) {
      showToast('ยกเลิกรายการจองกลุ่มแล้ว', 'success');
    }
  }, [bookings, showToast]);

  const handleDeleteBooking = useCallback(async (id: string) => {
    const updated = bookings.filter(b => b.id !== id);
    if (await updateBookingList(updated)) showToast('ลบรายการถาวรแล้ว', 'success');
  }, [bookings]);

  const handleDeleteBookingGroup = useCallback(async (groupId: string) => {
    const updated = bookings.filter(b => b.groupId !== groupId);
    if (await updateBookingList(updated)) showToast('ลบรายการกลุ่มถาวรแล้ว', 'success');
  }, [bookings]);

  const handleSelectRoom = useCallback((room: Room, date: string) => {
    setSelectedRoom(room);
    setSelectedDate(date);
    setCurrentPage('booking');
    setEditingBooking(null);
  }, []);

  const handleQuickBook = useCallback(() => {
    const defaultRoom = ROOMS.find(r => r.status === 'available') || ROOMS[0];
    setSelectedRoom(defaultRoom);
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setCurrentPage('booking');
    setEditingBooking(null);
  }, []);

  const handleBookingSubmit = useCallback(async (newBookingsData: Omit<Booking, 'id' | 'createdAt' | 'status'>[]) => {
    const createdBookings: Booking[] = newBookingsData.map(b => ({
      ...b,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      status: 'จองแล้ว',
    }));

    const updatedBookings = [...bookings, ...createdBookings];
    
    try {
      const savedBookings = await saveData('rooms', updatedBookings, bookings);
      setBookings(savedBookings);
      setLastUpdated(new Date());
      setCurrentPage('home');
      showToast('การจองห้องสำเร็จ!', 'success');
      fetchBookings(true);

      // จำไว้ว่าการจองนี้เป็นของผู้ใช้เครื่องนี้ (เบราว์เซอร์นี้) เพื่อให้กลับมาแก้ไข/ยกเลิกเองได้ทีหลัง
      // ถ้าเป็นการจองกลุ่ม (หลายห้อง/หลายวัน) เก็บแค่ groupId ก็ครอบคลุมทุกรายการในกลุ่มแล้ว
      if (createdBookings.length > 0) {
          const ownershipKey = createdBookings[0].groupId;
          if (ownershipKey) {
              addMyBookingId(ownershipKey);
              setMyBookingIds(prev => [...prev, ownershipKey]);
          } else {
              createdBookings.forEach(b => addMyBookingId(b.id));
              setMyBookingIds(prev => [...prev, ...createdBookings.map(b => b.id)]);
          }
      }

      // --- Send LINE Notification ---
      // ตั้งแต่ Worker v3.2 แจ้งเตือนจองห้องไม่ส่งเข้ากลุ่มทันที (ROOM_NOTIFY_MODE=daily)
      // Worker ตอบ { success: true, deferred: true } แล้วรวมไปไว้ในสรุป 06:00 น. แทน
      // ยังเรียก /notify ไว้เหมือนเดิม เพื่อให้สลับกลับเป็นส่งทันทีได้จาก Worker ที่เดียว
      // ลิงก์เอกสารแนบ — ใส่ไว้ท้ายข้อความ LINE จะทำให้กดเปิดได้เลยจากในแชท
      // (ตรวจว่าเป็น URL จริงก่อน กันข้อความมั่ว ๆ ที่ผู้จองพิมพ์ลงช่องนี้)
      const attachmentLine = (url?: string) => {
        const trimmed = url?.trim();
        return trimmed && /^https?:\/\//i.test(trimmed) ? `\n📎 เอกสารแนบ: ${trimmed}` : '';
      };

      let notifyResult: NotifyResult | null = null;
      try {
          if (createdBookings.length === 0) return;

          const isMultiBooking = createdBookings.length > 1 || createdBookings[0]?.isMultiDay;
          
          if (isMultiBooking) {
              const firstBooking = createdBookings[0];
              const roomNames = [...new Set(createdBookings.map(b => b.roomName))].join(', ');
              const allDates = createdBookings.map(b => new Date(b.date));
              const firstDate = new Date(Math.min.apply(null, allDates.map(d => d.getTime())));
              const lastDate = new Date(Math.max.apply(null, allDates.map(d => d.getTime())));
              
              const formatDate = (d: Date, withYear = true) => d.toLocaleDateString('th-TH', { 
                  day: 'numeric', 
                  month: 'short', 
                  year: withYear ? 'numeric' : undefined 
              });

              let dateRange;
              if (firstDate.getTime() === lastDate.getTime()) {
                  dateRange = formatDate(firstDate);
              } else {
                  // Format start date without year if it's the same year as end date
                  const startDateFormat = firstDate.getFullYear() === lastDate.getFullYear() ? formatDate(firstDate, false) : formatDate(firstDate);
                  dateRange = `${startDateFormat} - ${formatDate(lastDate)}`;
              }

              const arrangementLabel = (a?: string) => {
                if (!a) return null;
                if (a === 'classroom') return 'จัดโต๊ะรูปแบบคลาสรูม';
                if (a === 'u-shape') return 'จัดโต๊ะรูปแบบตัวยู U';
                if (a.startsWith('other:')) return `จัดโต๊ะ: ${a.slice(6)}`;
                return null;
              };
              const multiArrangement = arrangementLabel(firstBooking.roomArrangement);
              const notifyMessage = `🏫 จองห้องใหม่\n──────────────\n${roomNames}\n📅 ${dateRange} | ${firstBooking.startTime}–${firstBooking.endTime} น.\n📝 ${firstBooking.purpose}\n👤 ${firstBooking.bookerName}${multiArrangement ? `\n🪑 ${multiArrangement}` : ''}${attachmentLine(firstBooking.attachmentUrl)}`;
              notifyResult = await sendLineNotification(notifyMessage);
          } else { // Single booking
              const booking = createdBookings[0];
              const bookingDate = new Date(booking.date).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
              const getArrangementLabel = (a?: string) => {
                if (!a) return null;
                if (a === 'classroom') return 'จัดโต๊ะรูปแบบคลาสรูม';
                if (a === 'u-shape') return 'จัดโต๊ะรูปแบบตัวยู U';
                if (a.startsWith('other:')) return `จัดโต๊ะ: ${a.slice(6)}`;
                return null;
              };
              const arrangementText = getArrangementLabel(booking.roomArrangement);
              const notifyMessage = `🏫 จองห้องใหม่\n──────────────\n${booking.roomName}\n📅 ${bookingDate} | ${booking.startTime}–${booking.endTime} น.\n📝 ${booking.purpose}\n👤 ${booking.bookerName}${arrangementText ? `\n🪑 ${arrangementText}` : ''}${attachmentLine(booking.attachmentUrl)}`;
              notifyResult = await sendLineNotification(notifyMessage);
          }
      } catch (e) {
          console.error("Failed to send LINE notification:", e);
      }
      // จองสำเร็จแล้วแน่นอน แต่ถ้าเจ้าหน้าที่ไม่ได้รับแจ้งเตือน ผู้จองควรรู้ไว้ว่าต้องแจ้งเอง
      if (notifyResult && !notifyResult.ok) {
          showToast(`จองสำเร็จ แต่แจ้งเตือน LINE ไม่ถึงเจ้าหน้าที่ (${notifyResult.error})`, 'error');
      }
      // --- End Notification ---

    } catch (error: any) {
      showToast(`บันทึกการจองไม่สำเร็จ: ${error.message}`, 'error');
    }
  }, [bookings, showToast, fetchBookings]);

  const renderCurrentPage = () => {
    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center h-64 bg-surface-container-lowest rounded-xl shadow-card">
          <LoadingSpinner />
          <p className="mt-4 font-heading text-headline-sm text-on-surface-variant">กำลังดึงข้อมูลล่าสุดจากเซิร์ฟเวอร์...</p>
        </div>
      );
    }

    if (error && bookings.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[400px] bg-surface-container-lowest rounded-xl shadow-card text-center p-10">
          <div className="w-20 h-20 bg-error-container rounded-full flex items-center justify-center mb-6">
            <span className="text-4xl">🔌</span>
          </div>
          <p className="font-heading text-headline-lg text-error mb-4">โหลดข้อมูลไม่สำเร็จ</p>
          <div className="bg-error-container/40 p-4 rounded-lg mb-8 max-w-md mx-auto">
            <p className="font-body text-body-md text-on-error-container break-words leading-relaxed">
               {error}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button onClick={() => fetchBookings(false)} className="px-8 py-3">
              🔄 ลองใหม่อีกครั้ง
            </Button>

          </div>
        </div>
      );
    }

    switch (currentPage) {
      case 'booking':
        return (
          <BookingForm 
            room={editingBooking ? ROOMS.find(r => r.name === editingBooking.roomName)! : selectedRoom!} 
            rooms={ROOMS}
            date={editingBooking ? editingBooking.date : selectedDate} 
            existingBookings={bookings}
            onSubmit={handleBookingSubmit}
            onUpdate={handleBookingUpdate}
            bookingToEdit={editingBooking}
            onCancel={() => { setCurrentPage(editingBooking ? 'mybookings' : 'home'); setEditingBooking(null); }}
            showToast={showToast}
          />
        );
      case 'mybookings':
        return <MyBookingsPage
                  bookings={bookings}
                  onCancelBooking={handleCancelBooking}
                  onCancelBookingGroup={handleCancelBookingGroup}
                  onDeleteBooking={handleDeleteBooking}
                  onDeleteBookingGroup={handleDeleteBookingGroup}
                  onEditBooking={(b) => { setEditingBooking(b); setCurrentPage('booking'); }}
                  onBack={() => setCurrentPage('home')}
                  isAdmin={isAdmin}
                  myBookingIds={myBookingIds}
                />;
      case 'statistics':
        return <StatisticsPage bookings={bookings} onBack={() => setCurrentPage('home')} />;
      case 'home':
      default:
        return (
          <HomePage 
            rooms={ROOMS} 
            bookings={bookings} 
            onSelectRoom={handleSelectRoom}

            onNavigateToMyBookings={() => setCurrentPage('mybookings')}
            onQuickBook={handleQuickBook}
          />
        );
    }
  };
  
  return (
    <div className="mb-20">
      <SystemToolbar
        tabs={[
          { key: 'home',       label: 'หน้าแรก',    icon: <Home className="w-4 h-4" /> },
          { key: 'mybookings', label: 'ตารางการจอง', icon: <ClipboardList className="w-4 h-4" /> },
          { key: 'statistics', label: 'สรุปรายงาน', icon: <BarChart3 className="w-4 h-4" /> },
        ]}
        activeKey={currentPage === 'booking' ? 'home' : currentPage}
        onSelect={setCurrentPage}
        connectionStatus={connectionStatus}
        swipeHint={showSwipeHint}
        action={{
          label: 'จองห้อง',
          icon: <CalendarPlus className="w-4 h-4" />,
          onClick: handleQuickBook,
        }}
      />
      {renderCurrentPage()}
    </div>
  );
};

export default RoomBookingSystem;
