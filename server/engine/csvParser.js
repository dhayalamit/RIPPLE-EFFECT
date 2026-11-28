import fs from 'fs';
import path from 'path';

/**
 * Parse a CSV string into an array of objects keyed by header names.
 * Handles quoted fields with commas or quotes cleanly.
 */
export function parseCSV(csvText) {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) return [];

  const splitLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] !== undefined ? values[idx] : '';
    });
    return row;
  });
}

export function loadDatasetFromDir(dataDir) {
  const read = (filename) =>
    parseCSV(fs.readFileSync(path.join(dataDir, filename), 'utf-8'));

  return {
    employees: read('employees.csv'),
    workItems: read('work_items.csv'),
    dependencies: read('dependencies.csv'),
    decisions: read('decisions.csv'),
    rules: read('rules.csv'),
  };
}
