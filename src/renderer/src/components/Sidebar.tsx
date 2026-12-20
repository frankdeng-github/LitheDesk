import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  BookPlus,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  List,
  Plus,
  Search,
  X
} from 'lucide-react'
import type { ReferenceDocSummary, SidebarFileViewMode, WorkspaceEntry } from '@shared/ipc'
import {
  DEFAULT_SIDEBAR_WIDTH,
  clampSidebarWidth,
  compactSingleChildDirs,
  filterFlatFiles,
  flattenWorkspaceFiles,
  pruneEmptyDirectories,
  type CompactTreeNode
} from '@shared/workspace-tree'
import { ReferencePanel } from './ReferencePanel'

interface SidebarProps {
  workspacePath: string | null
  tree: WorkspaceEntry[]
  recentFiles: string[]
  activePath: string | null
  width: number
  fileViewMode: SidebarFileViewMode
  showEmptyFolders: boolean
  expandedFolders: readonly string[]
  references: ReferenceDocSummary[]
  referencesBusy: boolean
  onResizeWidth: (width: number) => void
  onCommitWidth: (width: number) => void
  onChangeFileViewMode: (mode: SidebarFileViewMode) => void
  onToggleShowEmptyFolders: () => void
  onChangeExpandedFolders: (next: string[]) => void
  onOpenFolder: () => void
  onOpenFile: () => void
  onCreateDocument: (targetDir?: string) => void
  onSelectFile: (filePath: string) => void
  onAddReferenceFiles: () => void
  onDropReferencePaths: (paths: string[]) => void
  onToggleReference: (refId: string, enabled: boolean) => void
  onRemoveReference: (refId: string) => void
  onOpenReference: (filePath: string) => void
  onAddFileToReferences: (filePath: string) => void
}

type SidebarTab = 'files' | 'references'

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

function isDocxFile(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.docx')
}

function TreeNode({
  node,
  depth,
  activePath,
  expandedSet,
  onToggleFolder,
  onSelectFile,
  onCreateInFolder,
  onAddFileToReferences
}: {
  node: CompactTreeNode
  depth: number
  activePath: string | null
  expandedSet: ReadonlySet<string>
  onToggleFolder: (folderPath: string) => void
  onSelectFile: (filePath: string) => void
  onCreateInFolder: (folderPath: string) => void
  onAddFileToReferences: (filePath: string) => void
}) {
  if (node.isDirectory) {
    const isExpanded = expandedSet.has(node.path)
    const paddingLeft = 6 + depth * 10
    return (
      <div className="tree-branch">
        <div
          className="tree-row tree-row--dir"
          style={{ paddingLeft }}
          title={node.path}
          role="button"
          tabIndex={0}
          aria-expanded={isExpanded}
          onClick={() => onToggleFolder(node.path)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onToggleFolder(node.path)
            }
          }}
        >
          <span className="tree-chevron" aria-hidden="true">
            {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </span>
          {isExpanded ? <FolderOpen size={13} /> : <Folder size={13} />}
          <span className="tree-row-name">{node.name}</span>
          <button
            type="button"
            className="tree-dir-add"
            title={`在「${node.name}」中新建文档`}
            aria-label={`在 ${node.name} 中新建文档`}
            onClick={(e) => {
              e.stopPropagation()
              onCreateInFolder(node.path)
            }}
          >
            <Plus size={12} />
          </button>
        </div>
        {isExpanded && node.children && node.children.length > 0 && (
          <div className="tree-children" style={{ marginLeft: paddingLeft + 11 }}>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                activePath={activePath}
                expandedSet={expandedSet}
                onToggleFolder={onToggleFolder}
                onSelectFile={onSelectFile}
                onCreateInFolder={onCreateInFolder}
                onAddFileToReferences={onAddFileToReferences}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  const isActive = activePath === node.path
  const isDocx = isDocxFile(node.path)
  const paddingLeft = 6 + depth * 10 + 14
  return (
    <div
      className={`tree-row tree-row--file ${isActive ? 'tree-row--active' : ''}`}
      style={{ paddingLeft }}
      role="button"
      tabIndex={0}
      onClick={() => onSelectFile(node.path)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelectFile(node.path)
        }
      }}
      title={node.path}
    >
      <FileText size={13} />
      <span className="tree-row-name">{node.name}</span>
      {isDocx && <span className="tree-file-badge tree-file-badge--docx">DOCX</span>}
      <button
        type="button"
        className="tree-file-ref-btn"
        title="加入参考资料"
        aria-label={`将 ${node.name} 加入参考资料`}
        onClick={(e) => {
          e.stopPropagation()
          onAddFileToReferences(node.path)
        }}
      >
        <BookPlus size={12} />
      </button>
    </div>
  )
}

export function Sidebar({
  workspacePath,
  tree,
  recentFiles,
  activePath,
  width,
  fileViewMode,
  showEmptyFolders,
  expandedFolders,
  references,
  referencesBusy,
  onResizeWidth,
  onCommitWidth,
  onChangeFileViewMode,
  onToggleShowEmptyFolders,
  onChangeExpandedFolders,
  onOpenFolder,
  onOpenFile,
  onCreateDocument,
  onSelectFile,
  onAddReferenceFiles,
  onDropReferencePaths,
  onToggleReference,
  onRemoveReference,
  onOpenReference,
  onAddFileToReferences
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>('files')
  const [searchQuery, setSearchQuery] = useState('')
  const [recentOpen, setRecentOpen] = useState(!workspacePath)
  const prevWorkspaceRef = useRef<string | null>(workspacePath)
  const resizingRef = useRef(false)
  const latestWidthRef = useRef(width)
  latestWidthRef.current = width

  useEffect(() => {
    if (!prevWorkspaceRef.current && workspacePath) {
      setRecentOpen(false)
    } else if (prevWorkspaceRef.current && !workspacePath) {
      setRecentOpen(true)
    }
    prevWorkspaceRef.current = workspacePath
  }, [workspacePath])

  const expandedSet = useMemo(() => new Set(expandedFolders), [expandedFolders])

  const compactNodes = useMemo(() => {
    const visibleTree = showEmptyFolders ? tree : pruneEmptyDirectories(tree)
    return compactSingleChildDirs(visibleTree)
  }, [showEmptyFolders, tree])

  const flatFiles = useMemo(
    () => flattenWorkspaceFiles(tree, workspacePath),
    [tree, workspacePath]
  )

  const filteredFlatFiles = useMemo(
    () => filterFlatFiles(flatFiles, searchQuery),
    [flatFiles, searchQuery]
  )

  const isSearchActive = searchQuery.trim().length > 0
  const showFlatList = isSearchActive || fileViewMode === 'flat'

  const handleToggleFolder = useCallback(
    (folderPath: string) => {
      if (expandedSet.has(folderPath)) {
        onChangeExpandedFolders(expandedFolders.filter((p) => p !== folderPath))
      } else {
        onChangeExpandedFolders([...expandedFolders, folderPath])
      }
    },
    [expandedFolders, expandedSet, onChangeExpandedFolders]
  )

  const handleCreateInFolder = useCallback(
    (folderPath: string) => {
      if (!expandedSet.has(folderPath)) {
        onChangeExpandedFolders([...expandedFolders, folderPath])
      }
      onCreateDocument(folderPath)
    },
    [expandedFolders, expandedSet, onChangeExpandedFolders, onCreateDocument]
  )

  const handleCollapseAll = useCallback(() => {
    onChangeExpandedFolders([])
  }, [onChangeExpandedFolders])

  const handleStartResize = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      resizingRef.current = true
      const startX = event.clientX
      const startWidth = latestWidthRef.current

      const onPointerMove = (moveEvent: globalThis.PointerEvent) => {
        if (!resizingRef.current) return
        const nextWidth = clampSidebarWidth(startWidth + (moveEvent.clientX - startX))
        latestWidthRef.current = nextWidth
        onResizeWidth(nextWidth)
      }

      const onPointerUp = () => {
        resizingRef.current = false
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)
        document.body.style.cursor = ''
        onCommitWidth(latestWidthRef.current)
      }

      document.body.style.cursor = 'col-resize'
      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    },
    [onCommitWidth, onResizeWidth]
  )

  return (
    <aside
      className="sidebar"
      style={{ width: clampSidebarWidth(width) }}
      aria-label="文件侧边栏"
    >
      <div className="sidebar-tabs" role="tablist" aria-label="侧边栏切换">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'files'}
          className={`sidebar-tab ${activeTab === 'files' ? 'sidebar-tab--active' : ''}`}
          onClick={() => setActiveTab('files')}
        >
          文件
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'references'}
          className={`sidebar-tab ${activeTab === 'references' ? 'sidebar-tab--active' : ''}`}
          onClick={() => setActiveTab('references')}
          onDragEnter={() => setActiveTab('references')}
        >
          <span>参考资料</span>
          {references.length > 0 && (
            <span className="sidebar-tab-badge">{references.length}</span>
          )}
        </button>
      </div>

      {activeTab === 'files' ? (
        <>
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
              onClick={() => onCreateDocument()}
              title="新建文档 (Ctrl+N)"
              aria-label="新建文档"
            >
              <FilePlus2 size={14} />
            </button>
          </div>

          <div className="sidebar-controls">
            <div className="sidebar-search-wrap">
              <Search size={12} className="sidebar-search-icon" aria-hidden="true" />
              <input
                type="text"
                className="sidebar-search-input"
                placeholder="搜索文档名或路径…"
                aria-label="搜索工作区文档"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="sidebar-search-clear"
                  aria-label="清空搜索"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <div className="sidebar-control-btns">
              <button
                type="button"
                className={`icon-btn sidebar-mini-btn ${fileViewMode === 'flat' ? 'icon-btn--active' : ''}`}
                onClick={() => onChangeFileViewMode(fileViewMode === 'tree' ? 'flat' : 'tree')}
                title={fileViewMode === 'tree' ? '切换到扁平列表视图' : '切换到目录树视图'}
                aria-label="切换树形或列表视图"
              >
                {fileViewMode === 'tree' ? <List size={13} /> : <FolderTree size={13} />}
              </button>
              <button
                type="button"
                className={`icon-btn sidebar-mini-btn ${showEmptyFolders ? 'icon-btn--active' : ''}`}
                onClick={onToggleShowEmptyFolders}
                title={
                  showEmptyFolders
                    ? '当前显示空文件夹，点击隐藏'
                    : '已隐藏不含文档的空文件夹，点击显示'
                }
                aria-label="显示或隐藏空文件夹"
              >
                {showEmptyFolders ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              {!showFlatList && expandedFolders.length > 0 && (
                <button
                  type="button"
                  className="icon-btn sidebar-mini-btn"
                  onClick={handleCollapseAll}
                  title="全部收起"
                  aria-label="全部收起文件夹"
                >
                  <ChevronsDownUp size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="sidebar-scroll">
            <div className="sidebar-section-label sidebar-section-row">
              <span className="tree-row-name">
                {workspacePath ? getBaseName(workspacePath) : '工作区'}
              </span>
              {flatFiles.length > 0 && (
                <span className="sidebar-file-count">
                  {isSearchActive ? `${filteredFlatFiles.length}/` : ''}
                  {flatFiles.length} 篇
                </span>
              )}
            </div>

            {showFlatList ? (
              filteredFlatFiles.length > 0 ? (
                filteredFlatFiles.map((file) => {
                  const isActive = activePath === file.path
                  const isDocx = isDocxFile(file.path)
                  return (
                    <div
                      key={file.path}
                      role="button"
                      tabIndex={0}
                      className={`flat-file-row ${isActive ? 'flat-file-row--active' : ''}`}
                      onClick={() => onSelectFile(file.path)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelectFile(file.path)
                        }
                      }}
                      title={file.path}
                    >
                      <span className="flat-file-name">
                        <FileText size={12} className="flat-file-icon" />
                        <span className="tree-row-name">{file.name}</span>
                        {isDocx && (
                          <span className="tree-file-badge tree-file-badge--docx">DOCX</span>
                        )}
                        <button
                          type="button"
                          className="tree-file-ref-btn"
                          title="加入参考资料"
                          aria-label={`将 ${file.name} 加入参考资料`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onAddFileToReferences(file.path)
                          }}
                        >
                          <BookPlus size={12} />
                        </button>
                      </span>
                      {file.relativeDir && (
                        <span className="flat-file-dir">{file.relativeDir}</span>
                      )}
                    </div>
                  )
                })
              ) : (
                <div className="sidebar-empty">
                  {isSearchActive
                    ? '未找到匹配的文档'
                    : workspacePath
                      ? '此文件夹暂无 .md / .docx 文档'
                      : '打开文件夹以浏览本地文档'}
                </div>
              )
            ) : compactNodes.length > 0 ? (
              compactNodes.map((node) => (
                <TreeNode
                  key={node.path}
                  node={node}
                  depth={0}
                  activePath={activePath}
                  expandedSet={expandedSet}
                  onToggleFolder={handleToggleFolder}
                  onSelectFile={onSelectFile}
                  onCreateInFolder={handleCreateInFolder}
                  onAddFileToReferences={onAddFileToReferences}
                />
              ))
            ) : (
              <div className="sidebar-empty">
                {workspacePath ? '此文件夹暂无 .md / .docx 文档' : '打开文件夹以浏览本地文档'}
              </div>
            )}
          </div>

          {recentFiles.length > 0 && (
            <div className="sidebar-recent">
              <button
                type="button"
                className="sidebar-recent-toggle"
                aria-expanded={recentOpen}
                onClick={() => setRecentOpen((v) => !v)}
              >
                {recentOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                <span>最近文件</span>
                <span className="sidebar-tab-badge">{recentFiles.length}</span>
              </button>
              {recentOpen && (
                <div className="sidebar-recent-list">
                  {recentFiles.map((filePath) => (
                    <button
                      key={filePath}
                      type="button"
                      className={`tree-row tree-row--recent ${activePath === filePath ? 'tree-row--active' : ''}`}
                      onClick={() => onSelectFile(filePath)}
                      title={filePath}
                    >
                      <FileText size={12} />
                      <span className="tree-row-name">{getBaseName(filePath)}</span>
                      {isDocxFile(filePath) && (
                        <span className="tree-file-badge tree-file-badge--docx">DOCX</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <ReferencePanel
          references={references}
          busy={referencesBusy}
          fullHeight
          onAddFiles={onAddReferenceFiles}
          onDropPaths={onDropReferencePaths}
          onToggle={onToggleReference}
          onRemove={onRemoveReference}
          onOpenReference={onOpenReference}
        />
      )}

      <div
        className="sidebar-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="拖拽调整侧边栏宽度"
        title="拖拽调整宽度（双击恢复默认）"
        onPointerDown={handleStartResize}
        onDoubleClick={() => {
          onResizeWidth(DEFAULT_SIDEBAR_WIDTH)
          onCommitWidth(DEFAULT_SIDEBAR_WIDTH)
        }}
      />
    </aside>
  )
}
