import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { Shell, Card } from '@/components/ohda-ui';
import { SealMark } from '@/components/seal-mark';

export default function NotFound() {
  return (
    <Shell>
      <div className="page-container narrow">
        <Card className="notice-card not-found-card">
          <span className="not-found-seal" aria-hidden="true"><SealMark size={72} rings={false} /></span>
          <h1>الصفحة مو موجودة</h1>
          <p>يمكن الرابط ناقص أو انتهت صلاحيته. تأكد من الرابط اللي وصلك، أو ارجع للرئيسية.</p>
          <Link className="button button-primary" href="/">الرئيسية <ArrowLeft size={17} /></Link>
        </Card>
      </div>
    </Shell>
  );
}
