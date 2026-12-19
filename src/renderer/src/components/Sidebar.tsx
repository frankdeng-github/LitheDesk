import {
  FilePlus2,
  FileText,
  Folder,
  FolderOpen
} from 'lucide-react'
import type { ReferenceDocSummary, WorkspaceEntry } from '@shared/ipc'
import { ReferencePanel } from './ReferencePanel'

interface SidebarProps {
  workspacePath: string | null
  tree: WorkspaceEntry[]
  recentFiles: string[]
  activePath: string | null
  references: ReferenceDocSummary[]
  referencesBusy: boolean
  onOpenFolder: () => void
  onOpenFile: () => void
  onCreateDocument: () => void
  onSelectFile: (filePath: string) => void
  onAddReferenceFiles: () => void
  onDropReferencePaths: (paths: string[]) => void
  onToggleReference: (refId: string, enabled: boolean) => void
  onRemoveReference: (refId: string) => void
}

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

function TreeNode({
  entry,
  depth,
  activePath,
  onSelectFile
}: {
  entry: WorkspaceEntry
  depth: number
  activePath: string | null
  onSelectFile: (filePath: string) => void
}) {
  const paddingLeft = 8 + depth * 14
  if (entry.isDirectory) {
    return (
      <div>
        <div className="tree-row" style={{ paddingLeft }} title={entry.path}>
          <Folder size={13} />
          <span className="tree-row-name">{entry.name}</span>
        </div>
        {entry.children?.map((child) => (
          <TreeNode
            key={child.path}
            entry={child}
            depth={depth + 1}
            activePath={activePath}
            onSelectFile={onSelectFile}
          />
        ))}
      </div>
    )
  }

  const isActive = activePath === entry.path
  return (
    <button
      type="button"
      className={`tree-row ${isActive ? 'tree-row--active' : ''}`}
      style={{ paddingLeft }}
      onClick={() => onSelectFile(entry.path)}
      title={entry.path}
    >
      <FileText size={13} />
      <span className="tree-row-name">{entry.name}</span>
    </button>
  )
}

export function Sidebar({
  workspacePath,
  tree,
  recentFiles,
  activePath,
  references,
  referencesBusy,
  onOpenFolder,
  onOpenFile,
  onCreateDocument,
  onSelectFile,
  onAddReferenceFiles,
  onDropReferencePaths,
  onToggleReference,
  onRemoveReference
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="文件侧边栏">
      <div className="sidebar-actions">
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenFolder}
          title="打开文件夹 (Ctrl+Shift+O)"
        >
          <FolderOpen size={14} />
          <span>文件夹</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenFile}
          title="打开文件 (Ctrl+O)"
        >
          <FileText size={14} />
          <span>打开</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onCreateDocument}
          title="新建文档 (Ctrl+N)"
        >
          <FilePlus2 size={14} />
        </button>
      </div>

      <div className="sidebar-scroll">
        <div className="sidebar-section-label">
          {workspacePath ? getBaseName(workspacePath) : '工作区'}
        </div>
        {tree.length > 0 ? (
          tree.map((entry) => (
            <TreeNode
              key={entry.path}
              entry={entry}
              depth={0}
              activePath={activePath}
              onSelectFile={onSelectFile}
            />
          ))
        ) : (
          <div className="sidebar-empty">
            {workspacePath ? '此文件夹暂无 Markdown 文档' : '打开文件夹以浏览本地文档'}
          </div>
        )}

        {recentFiles.length > 0 && (
          <>
            <div className="sidebar-section-label" style={{ marginTop: 12 }}>
              最近文件
            </div>
            {recentFiles.map((filePath) => (
              <button
                key={filePath}
                type="button"
                className={`tree-row ${activePath === filePath ? 'tree-row--active' : ''}`}
                onClick={() => onSelectFile(filePath)}
                title={filePath}
              >
                <FileText size={13} />
                <span className="tree-row-name">{getBaseName(filePath)}</span>
              </button>
            ))}
          </>
        )}
      </div>

      <ReferencePanel
        references={references}
        busy={referencesBusy}
        onAddFiles={onAddReferenceFiles}
        onDropPaths={onDropReferencePaths}
        onToggle={onToggleReference}
        onRemove={onRemoveReference}
      />
    </aside>
  )
}
