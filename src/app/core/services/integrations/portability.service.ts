import { Injectable } from '@angular/core';
import { TaskService } from '../project/task.service';
import { ProjectService } from '../project/project.service';
import { PlanningService } from '../project/planning.service';
import {
  ImportSource,
  exportTasksToCsv,
  exportWorkspaceToJson,
  buildPdfReportHtml,
  parseCsvText,
  importTasksFromRows,
  importTasksFromJson
} from '../../utils/project/portability.util';
import { Task } from '../../models/project.model';

@Injectable({
  providedIn: 'root'
})
export class PortabilityService {
  constructor(
    private taskService: TaskService,
    private projectService: ProjectService,
    private planningService: PlanningService
  ) {}

  private triggerDownload(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  downloadCsv(tasks: Task[], projectSlug: string = 'workspace') {
    const csv = exportTasksToCsv(tasks, this.projectService.projects());
    const date = new Date().toISOString().slice(0, 10);
    this.triggerDownload(csv, `bilo-${projectSlug}-${date}.csv`, 'text/csv;charset=utf-8;');
  }

  downloadJson(projectId?: string) {
    const proj = projectId
      ? this.projectService.projects().find(p => p.id === projectId)
      : this.projectService.activeProject();
    const pid = proj?.id || '';
    const tasks = this.taskService.tasks().filter(t => !pid || t.project_id === pid);
    const json = exportWorkspaceToJson({
      project: proj,
      tasks,
      goals: this.planningService.getGoalsForProject(pid),
      milestones: this.planningService.getMilestonesForProject(pid),
      sprints: this.planningService.getSprintsForProject(pid),
      releases: this.planningService.getReleasesForProject(pid)
    });
    const date = new Date().toISOString().slice(0, 10);
    this.triggerDownload(json, `bilo-${proj?.slug || 'workspace'}-${date}.json`, 'application/json;charset=utf-8;');
  }

  openPdfReport(projectId?: string) {
    const proj = projectId
      ? this.projectService.projects().find(p => p.id === projectId)
      : this.projectService.activeProject();
    const pid = proj?.id || '';
    const tasks = this.taskService.tasks().filter(t => !pid || t.project_id === pid);
    const html = buildPdfReportHtml(
      proj || null,
      tasks,
      this.planningService.getMilestonesForProject(pid),
      this.planningService.getSprintsForProject(pid)
    );

    const win = window.open('', '_blank', 'width=960,height=720');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => {
        try { win.print(); } catch {}
      }, 250);
    } else {
      // Fallback when browser blocks popups: download printable HTML report
      const date = new Date().toISOString().slice(0, 10);
      this.triggerDownload(html, `bilo-report-${proj?.slug || 'workspace'}-${date}.html`, 'text/html;charset=utf-8;');
    }
  }

  async importFromFile(
    file: File,
    source: ImportSource = 'auto',
    targetProjectId?: string
  ): Promise<{ importedCount: number; detectedSource: string }> {
    const pid = targetProjectId || this.projectService.activeProject()?.id || this.projectService.projects()[0]?.id || '';
    if (!pid) {
      throw new Error('No active project available for import.');
    }
    const ext = (file.name.split('.').pop() || '').toLowerCase();

    let parsedTasks: Partial<Task>[] = [];
    let detectedSource: string = source.toUpperCase();

    if (ext === 'xlsx' || ext === 'xls') {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (firstSheet) {
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[firstSheet]);
        parsedTasks = importTasksFromRows(rows, source, pid);
        detectedSource = 'Excel';
      }
    } else if (ext === 'json') {
      const text = await file.text();
      let jsonData: unknown;
      try {
        jsonData = JSON.parse(text);
      } catch {
        throw new Error('Invalid JSON file format.');
      }
      const res = importTasksFromJson(jsonData, source, pid);
      parsedTasks = res.tasks;
      detectedSource = res.detectedSource;
    } else {
      const text = await file.text();
      const rows = parseCsvText(text);
      parsedTasks = importTasksFromRows(rows, source, pid);
      detectedSource = source === 'auto' ? 'CSV' : source.toUpperCase();
    }

    let importedCount = 0;
    for (const t of parsedTasks) {
      const created = await this.taskService.createTask({ ...t, project_id: pid });
      if (created) {
        importedCount++;
      }
    }

    return { importedCount, detectedSource };
  }
}
