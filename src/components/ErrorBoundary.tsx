import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิดในการทำงานของระบบ',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyDetail = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          if (parsed.error.toLowerCase().includes('quota')) {
            friendlyDetail =
              'โควต้าการใช้งานฐานข้อมูลรายวันเต็มชั่วคราว กรุณาลองใหม่อีกครั้งในวันถัดไปหรืออัปเกรดแผนใช้งาน';
          } else if (parsed.error.toLowerCase().includes('permission')) {
            friendlyDetail =
              'ไม่มีสิทธิ์เข้าถึงข้อมูลส่วนนี้ กรุณาตรวจสอบการเข้าสู่ระบบด้วยบัญชี Google ที่ยืนยันตัวตนแล้ว';
          } else {
            friendlyDetail = parsed.error;
          }
        }
      } catch {
        // Keep plain string message
      }

      return (
        <div className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl p-8 shadow-sm">
            <div className="flex items-center gap-3 text-rose-700 dark:text-rose-400 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                ระบบพบข้อผิดพลาดในการเชื่อมต่อข้อมูล
              </h1>
            </div>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed mb-6">{friendlyDetail}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tactile-press inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[var(--accent)] rounded-full hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              โหลดหน้าเว็บใหม่
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
