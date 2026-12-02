import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { getServerHealth, sendSupportMessage } from '../services/userApi';

interface SupportContactPanelProps {
  userName: string;
  userEmail: string;
}

export function SupportContactPanel({
  userName,
  userEmail,
}: SupportContactPanelProps) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [supportEmail, setSupportEmail] = useState(
    'openpagesnetwork.team@gmail.com'
  );

  useEffect(() => {
    getServerHealth()
      .then((h) => {
        if (h.supportEmail) setSupportEmail(h.supportEmail);
      })
      .catch(() => {
        // Ignore silent fetch error
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSentSuccess(false);

    if (subject.trim().length < 2 || message.trim().length < 5) {
      setErrorMsg('Please enter a subject and your question.');
      return;
    }

    setSending(true);
    try {
      const res = await sendSupportMessage({
        name: userName,
        email: userEmail,
        subject: subject.trim(),
        message: message.trim(),
      });
      if (res.supportEmail) setSupportEmail(res.supportEmail);
      setSubject('');
      setMessage('');
      setSentSuccess(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not send your message. Please email us directly.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
            Questions &amp; Support
          </h3>
          <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
            Need help with a book, your library, or your account? Send us a note directly.
          </p>
        </div>

        <a
          href={`mailto:${supportEmail}`}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#008C96] dark:text-[#29C8D3] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>{supportEmail}</span>
        </a>
      </div>

      {sentSuccess && (
        <div className="px-4 py-3 rounded-lg border border-[#00A9B5]/40 bg-[#00A9B5]/[0.07] dark:bg-[#00A9B5]/[0.12] text-[13px] font-medium text-[#141414] dark:text-[#F5F3EE] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
          <span>
            Your question has been sent to {supportEmail}. We will reply to {userEmail}.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-[#DC2626]/35 bg-[#FEF2F2] dark:bg-[#2A1517] text-[13px] font-medium text-[#991B1B] dark:text-[#FCA5A5]">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject (e.g., Missing chapter or account question)"
          className="w-full h-10 px-3.5 rounded-lg border border-[#D8D2C8] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[13.5px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors"
        />
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write your question..."
          className="w-full p-3.5 rounded-lg border border-[#D8D2C8] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[13.5px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors resize-y"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] text-[#7A746B] dark:text-[#928C82]">
            Replies go to {userEmail}
          </span>
          <button
            type="submit"
            disabled={sending}
            className="h-9 px-4 rounded-lg border border-[#D4CEC4] dark:border-[#322E29] bg-white dark:bg-[#1A1816] hover:border-[#141414] dark:hover:border-[#F5F3EE] text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] inline-flex items-center gap-2 disabled:opacity-55 transition-colors cursor-pointer whitespace-nowrap"
          >
            {sending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{sending ? 'Sending...' : 'Email Support'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
