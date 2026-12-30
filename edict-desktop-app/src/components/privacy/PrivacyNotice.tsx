import { Button } from '../../design-system/primitives';
import { Modal } from '../Modal';

export function PrivacyNotice({ open, onClose, returnFocus }: {
  open: boolean;
  onClose(): void;
  returnFocus?: () => HTMLElement | null;
}) {
  return <Modal open={open} title="Privacidade e LGPD" size="default" onClose={onClose} returnFocus={returnFocus}
    footer={<Button variant="secondary" onClick={onClose}>Fechar</Button>}>
    <PrivacyNoticeContent autoFocus />
  </Modal>;
}

export function PrivacyNoticeContent({ autoFocus = false }: { autoFocus?: boolean }) {
  return <article aria-label="Aviso de privacidade">
      <p className="text-ink-muted" tabIndex={autoFocus ? -1 : undefined} data-modal-autofocus={autoFocus || undefined}>Prévia do aviso de privacidade, em revisão.</p>

      <h3 className="text-subtitle font-medium">Quem é responsável pelos dados</h3>
      <p>O escritório que usa o Edict é o controlador dos dados. A identificação completa e o canal de contato serão informados na versão oficial deste aviso.</p>

      <h3 className="text-subtitle font-medium">Colaboradores e acesso</h3>
      <p>O Edict usa dados de conta e perfil profissional para identificar quem entra e vincular as atividades à pessoa responsável. O serviço de autenticação pode guardar o identificador da conta, a data da sessão e o IP. O histórico de acessos em desenvolvimento terá consulta administrativa para fins de segurança.</p>

      <h3 className="text-subtitle font-medium">Leads, clientes e processos</h3>
      <p>Dados de identificação, contato, demandas, documentos e informações processuais são usados no atendimento e na atuação jurídica. Conforme o caso, o conteúdo pode incluir dados de terceiros e informações sensíveis, como dados de saúde em laudos.</p>

      <h3 className="text-subtitle font-medium">Documentos, voz e Sophia</h3>
      <p>O Edict usa serviços de autenticação, armazenamento e, conforme o recurso solicitado, leitura de documentos, inteligência artificial e processamento de voz. A versão oficial detalhará os compartilhamentos e as transferências internacionais aplicáveis.</p>

      <h3 className="text-subtitle font-medium">Prazos de guarda</h3>
      <p>Os prazos variam conforme a finalidade, as obrigações aplicáveis e a necessidade de exercício de direitos. A versão oficial descreverá os prazos ou critérios de guarda por categoria de dado.</p>

      <h3 className="text-subtitle font-medium">Seus direitos</h3>
      <p>Você pode solicitar confirmação do tratamento, acesso e correção, entre outros direitos previstos na LGPD. O canal de privacidade será informado na versão oficial deste aviso.</p>
    </article>;
}
