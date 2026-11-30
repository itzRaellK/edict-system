import { useRef, type KeyboardEvent } from 'react';
import type { WorkspaceNavigation } from '../../shared/workspace-tabs';
import { IconButton } from '../design-system/primitives';
import { useExperience } from '../feedback/ExperienceProvider';

export function WorkspaceTabs({ navigation, onActivate, onClose }: {
  navigation: WorkspaceNavigation; onActivate(id: string): void; onClose(id: string): void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const { play } = useExperience();
  const activate = (id: string) => { if (id !== navigation.activeId) { play('tap'); onActivate(id); } };
  function keyDown(event: KeyboardEvent, index: number) {
    const count = navigation.tabs.length;
    const next = event.key === 'ArrowRight' ? (index + 1) % count : event.key === 'ArrowLeft' ? (index + count - 1) % count : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : -1;
    if (next >= 0) {
      event.preventDefault(); activate(navigation.tabs[next].id);
      list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
    } else if (event.key === 'Delete' && navigation.tabs[index].closable) {
      event.preventDefault(); play('tap'); onClose(navigation.tabs[index].id);
    }
  }
  return <div className="workspace-tabs" role="tablist" aria-label="Páginas abertas" ref={list}>
    {navigation.tabs.map((tab, index) => <div className={`workspace-tab ${tab.id === navigation.activeId ? 'is-active' : ''}`} key={tab.id}>
      <button type="button" role="tab" id={`tab-${tab.id}`} aria-controls={`page-${tab.id}`} aria-selected={tab.id === navigation.activeId} tabIndex={tab.id === navigation.activeId ? 0 : -1} onClick={() => activate(tab.id)} onKeyDown={event => keyDown(event, index)}>{tab.title}</button>
      {tab.closable && <IconButton variant="danger" className="tab-close" label={`Fechar ${tab.title}`} icon="close" onClick={() => { play('tap'); onClose(tab.id); }} />}
    </div>)}
  </div>;
}
