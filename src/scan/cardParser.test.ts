import { describe, expect, it } from 'vitest'
import { luhnCheck } from '../bin/detect'
import { mergeParsedCardScans, parseCardOcr } from './cardParser'
import type { OcrResult } from './types'

function ocr(...lines: string[]): OcrResult {
  return { lines: lines.map((text) => ({ text })), fullText: lines.join('\n'), durationMs: 42 }
}

function withCheckDigit(prefix: string) {
  for (let digit = 0; digit <= 9; digit += 1) {
    const candidate = prefix + digit
    if (luhnCheck(candidate)) return candidate
  }
  throw new Error('No Luhn check digit')
}

describe('parseCardOcr', () => {
  it('uses the hit in the local BIN table and parses Chinese debit card details', () => {
    const pan = withCheckDigit('622202123456789012')
    const result = parseCardOcr(ocr(
      '中国工商银行', '银联储蓄卡', pan, '姓名：张三', '有效期 05/2029', '客服电话 95588',
    ))
    expect(result).toMatchObject({
      cardNumber: pan,
      bankName: '中国工商银行',
      bankKey: 'icbc',
      cardType: 'debit',
      holder: '张三',
      expiry: '05/29',
      suggestedNickname: '工商银行 储蓄卡',
      luhnValid: true,
      warnings: [],
      confidence: { cardNumber: 'high', bank: 'high', holder: 'high', expiry: 'high' },
    })
  })

  it('recognizes an English issuer and keeps branding separate from the holder', () => {
    const result = parseCardOcr(ocr(
      'CHINA MERCHANTS BANK', 'UNIONPAY', 'VISA SIGNATURE', 'PLATINUM GOLD', 'ELECTRONIC USE ONLY',
      'CREDIT CARD', '４１１１-１１１１-１１１１-１１１１', 'GOOD THRU', '09-28', 'ZHANG SAN',
    ))
    expect(result).toMatchObject({
      bankKey: 'cmb',
      bankName: '招商银行',
      cardType: 'credit',
      suggestedNickname: '招商银行 信用卡',
      cardNumber: '4111111111111111',
      cardNumberFormatted: '4111 1111 1111 1111',
      holder: 'ZHANG SAN',
      expiry: '09/28',
    })
    expect(parseCardOcr(ocr('BANK OF CHINA', 'MASTERCARD PLATINUM', 'GOOD THRU', '11/28')).holder).toBeUndefined()
  })

  it('uses an unlisted Chinese issuer printed on the card', () => {
    expect(parseCardOcr(ocr('苏州银行', 'DEBIT', '4111 1111 1111 1111'))).toMatchObject({
      bankName: '苏州银行', cardType: 'debit', suggestedNickname: '苏州银行 储蓄卡',
    })
  })

  it.each([
    ['4l11 111I 11|1 1111', '4111111111111111'],
    ['453q 1488 O343 6467', '4539148803436467'],
    ['4D00 OO00 00O0 0002', '4000000000000002'],
    ['S', '5'], ['s', '5'], ['B', '8'], ['Z', '2'], ['z', '2'], ['G', '6'], ['o', '0'],
  ])('corrects digit-like OCR characters in card number %s', (printed, expected) => {
    const pan = expected.length === 1 ? withCheckDigit('41111111111111' + expected) : expected
    const corrupted = expected.length === 1 ? `${pan.slice(0, 14)}${printed}${pan.at(-1)}` : printed
    const result = parseCardOcr(ocr('CARD NUMBER', corrupted, 'CHEN WEI'))
    expect(result.cardNumber).toBe(pan)
    expect(result.luhnValid).toBe(true)
    expect(result.holder).toBe('CHEN WEI')
    expect(result.confidence.cardNumber).toBe('medium')
    expect(result.warnings).toContain('卡号包含自动纠正的字符，请核对')
  })

  it('joins four digit groups across two or four successive OCR lines', () => {
    for (const groups of [
      ['4539 1488', '0343 6467'],
      ['4539', '1488', '0343', '6467'],
    ]) {
      const result = parseCardOcr(ocr('CARD NUMBER', ...groups, 'LI MING'))
      expect(result.cardNumber).toBe('4539148803436467')
      expect(result.luhnValid).toBe(true)
    }
  })

  it('prioritizes a Luhn-valid known network candidate and preserves plausible failed checks', () => {
    const result = parseCardOcr(ocr(
      'CARD NUMBER 4111 2345 6789 0123', '4539 1488 0343 6467',
      '热线 400-123-4567', '联系电话 010-23456789', '13512345678', '95588',
    ))
    expect(result.cardNumber).toBe('4539148803436467')
    const uncertain = parseCardOcr(ocr('4111 2345 6789 0123'))
    expect(uncertain.cardNumber).toBe('4111234567890123')
    expect(uncertain.luhnValid).toBe(false)
    expect(uncertain.warnings).toContain('卡号未通过 Luhn 校验，请核对')
  })

  it('ignores the start date and normalizes the later valid expiry', () => {
    expect(parseCardOcr(ocr('VALID FROM 12/2028 VALID THRU 04-2027')).expiry).toBe('04/27')
    expect(parseCardOcr(ocr('VALID FROM', '09/23 VALID THRU', '11/2029')).expiry).toBe('11/29')
    expect(parseCardOcr(ocr('MONTH / YEAR', '08/22-12/28', '13/30')).expiry).toBe('12/28')
    expect(parseCardOcr(ocr('VALID FROM 11/22')).expiry).toBeUndefined()
    expect(parseCardOcr(ocr('EXP 02/2030')).expiry).toBe('02/30')
  })

  it('identifies labeled security codes and favors a last-four pair on the back', () => {
    const result = parseCardOcr(ocr('服务热线 400-123-4567', '2025', '800', '1234 567', '922'), 'back')
    expect(result.cvv).toBe('567')
    expect(result.confidence.cvv).toBe('medium')
    expect(result.cardNumber).toBeUndefined()
    expect(parseCardOcr(ocr('CVN2：', '0745'), 'back').cvv).toBe('0745')
    expect(parseCardOcr(ocr('安全码 1234-678')).cvv).toBe('678')
    expect(parseCardOcr(ocr('客服电话 843', '2024', '95588'), 'back').cvv).toBeUndefined()
    expect(parseCardOcr(ocr('123')).cvv).toBeUndefined()
  })

  it('extracts a Chinese resident ID and its end date', () => {
    const result = parseCardOcr(ocr(
      '中华人民共和国居民身份证', '姓名 李明 性别 男', '公民身份号码 110105 19491231 002x',
      '出生 1949.12.31', '有效期限 2020.09.01-2030.09.01',
    ))
    expect(result).toMatchObject({
      cardType: 'id',
      idNumber: '11010519491231002X',
      cardNumber: '11010519491231002X',
      holder: '李明',
      expiry: '09/30',
      luhnValid: null,
      suggestedNickname: '居民身份证',
      warnings: [],
    })
    expect(parseCardOcr(ocr('姓名 李明', '11010519491231002x')).cardType).toBe('id')
    expect(parseCardOcr(ocr('居民身份证', '有效期限 2020.09.01-长期'), 'id').expiry).toBeUndefined()
  })

  it('parses a social or health insurance card number alongside a bank number', () => {
    expect(parseCardOcr(ocr('中华人民共和国社会保障卡', '姓名：王芳', '银行卡号 6222021234567890123',
      '社会保障卡号 AB123456789'), 'id')).toMatchObject({
      cardType: 'id', idNumber: 'AB123456789', cardNumber: 'AB123456789',
      holder: '王芳', suggestedNickname: '社会保障卡',
    })
    expect(parseCardOcr(ocr('医保卡', '医保编号 1234567890'))).toMatchObject({
      cardType: 'id', cardNumber: '1234567890', suggestedNickname: '医保卡',
    })
  })

  it('handles empty, noisy and text-only OCR responses', () => {
    expect(parseCardOcr(ocr())).toEqual({ rawText: '', warnings: ['未识别到卡号'], confidence: {} })
    const noise = parseCardOcr(ocr('UNIONPAY', 'NOISE TEXT', '###', '400-123-4567 123', '010-23456789 1234', '13912345678'))
    expect(noise.cardNumber).toBeUndefined()
    expect(noise.holder).toBeUndefined()
    expect(noise.expiry).toBeUndefined()
    expect(parseCardOcr({ lines: [], fullText: 'CARD NUMBER\n4111 1111 1111 1111', durationMs: 1 }).cardNumber)
      .toBe('4111111111111111')
  })
})

describe('mergeParsedCardScans', () => {
  it('keeps front fields, accepts the back security code and combines OCR text', () => {
    const front = parseCardOcr(ocr('CHINA MERCHANTS BANK', '4111111111111111', 'EXPIRES 07/29', 'LI MING'))
    const back = parseCardOcr(ocr('BANK OF CHINA', '4539148803436467', 'VALID THRU 10/26', 'CVV 099', 'CHEN WEI'), 'back')
    const merged = mergeParsedCardScans(front, back, 'back')
    expect(merged).toMatchObject({
      cardNumber: front.cardNumber,
      cardNumberFormatted: front.cardNumberFormatted,
      bankName: front.bankName,
      bankKey: front.bankKey,
      holder: 'LI MING',
      expiry: '07/29',
      cvv: '099',
      rawText: `${front.rawText}\n${back.rawText}`,
      confidence: { cardNumber: 'high', cvv: 'high' },
    })
  })

  it('fills missing fields and de-duplicates warnings and raw text', () => {
    const front = parseCardOcr(ocr('4111111111111111'))
    const back = parseCardOcr(ocr('NAME ZHANG SAN', 'BANK OF CHINA', 'CVC 522'), 'back')
    expect(mergeParsedCardScans(front, back, 'back')).toMatchObject({ holder: 'ZHANG SAN', bankKey: 'boc', cvv: '522' })
    const empty = parseCardOcr(ocr('UNIONPAY'))
    expect(mergeParsedCardScans(empty, empty, 'front')).toMatchObject({
      warnings: ['未识别到卡号'], rawText: 'UNIONPAY',
    })
  })
})
