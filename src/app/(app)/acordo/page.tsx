import { AgreementPanel } from '@/components/AgreementPanel';
import { Alert, SectionTitle } from '@/components/ui';

export const metadata = { title: 'Acordo do casal' };

export default function AcordoPage() {
  return (
    <div className="space-y-4">
      <SectionTitle
        eyebrow="Consentimento"
        title="Acordo do casal"
        description="Um combinado vivo: limites, regras, palavra de parada e cuidado. Não é contrato jurídico — é conversa registrada para os dois consultarem."
      />

      <Alert tone="info">
        Qualquer um pode mudar de ideia. Pausar ou encerrar não exige justificativa e não gera
        notificação de rejeição.
      </Alert>

      <AgreementPanel cardId={null} title="Acordo geral" />
    </div>
  );
}
