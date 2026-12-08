import { describe, expect, it } from 'vitest'
import { odFileName, odWindow, regNoOk, toCsv, toPrintHtml, type OdSheet } from '../src/features/od/sheet'

const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m).toISOString()
const sheet: OdSheet = {
  event: { id: 'e1', title: 'Hack <Night>', place: 'SJT 101', starts_at: at(16), ends_at: at(19), od_from: at(16), od_to: at(19) },
  club: { name: 'Robotics', institution: 'VIT Vellore', verified: true },
  rows: [
    { user_id: 'a', name: 'Asha "AJ" Rao', alias: 'aj', reg_no: '22BEC1234', programme: 'B.Tech ECE', year: '3', checked_in_at: at(16, 5) },
    { user_id: 'b', name: '=HYPERLINK("x")', alias: 'b', reg_no: '', programme: '', year: '', checked_in_at: null },
  ],
  missing: 1,
  generated_at: at(20),
}

describe('OD sheet', () => {
  it('formats the OD window day-first with 12h times', () => {
    expect(odWindow(at(16), at(19))).toBe('08-12-2026, 04:00 PM to 07:00 PM')
    expect(odWindow(at(23), new Date(2026, 11, 9, 1).toISOString())).toBe('08-12-2026 11:00 PM to 09-12-2026 01:00 AM')
  })
  it('validates registration numbers', () => {
    expect(regNoOk(' 22bec1234 ')).toBe(true)
    expect(regNoOk('12')).toBe(false)
    expect(regNoOk('22 BEC')).toBe(false)
  })
  it('writes a CSV Excel can open, with quotes escaped and formulas defused', () => {
    const csv = toCsv(sheet)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain('"Asha ""AJ"" Rao"')
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain('"1","22BEC1234","Asha ""AJ"" Rao","B.Tech ECE","3","08-12-2026","04:00 PM","07:00 PM","04:05 PM"')
    expect(csv).toContain('"Marked by organiser"')
  })
  it('prints an escaped A4 sheet with signature lines', () => {
    const html = toPrintHtml(sheet, { coordinator: 'Asha', faculty: 'Dr. <b>R</b>', department: 'SENSE' })
    expect(html).toContain('Hack &lt;Night&gt;')
    expect(html).toContain('Dr. &lt;b&gt;R&lt;/b&gt;')
    expect(html).not.toContain('<Night>')
    expect(html).toContain('Faculty coordinator')
    expect(html).toContain('VIT Vellore · SENSE')
  })
  it('names files after the event and date', () => {
    expect(odFileName(sheet, 'csv')).toBe('OD-hack-night-08-12-2026.csv')
  })
})
