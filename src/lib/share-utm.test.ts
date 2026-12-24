// 공유 주소 utm 붙이기 시험(2026-12-25)
import { describe, expect, it } from 'vitest';
import { shareCampaignForPath, withShareUtm } from './share-utm';

const q = (url: string) => Object.fromEntries(new URL(url).searchParams);

describe('withShareUtm', () => {
  it('쿼리 없는 블로그 주소에 utm 세 개를 붙인다', () => {
    const out = withShareUtm('https://ulmadna.com/blog/toilet-replacement-cost', 'kakao', 'blog');
    expect(out).toBe('https://ulmadna.com/blog/toilet-replacement-cost?utm_source=share&utm_medium=kakao&utm_campaign=blog');
  });

  it('기존 쿼리(저장 견적 d·ref=share·c)와 #조각은 값 그대로 둔다', () => {
    const src = 'https://ulmadna.com/calc/wallpaper/result?d=AbC-_9x.y&ref=share&c=wallpaper#sum';
    const out = withShareUtm(src, 'copy', 'calc');
    const p = q(out);
    expect(p.d).toBe('AbC-_9x.y');
    expect(p.ref).toBe('share');
    expect(p.c).toBe('wallpaper');
    expect(p.utm_source).toBe('share');
    expect(p.utm_medium).toBe('copy');
    expect(p.utm_campaign).toBe('calc');
    expect(new URL(out).hash).toBe('#sum');
  });

  it('쉼표가 든 값(on=a,b)도 읽으면 같은 값', () => {
    const out = withShareUtm('https://ulmadna.com/?a=34&h=over20&off=woodwork,finish', 'kakao', 'home');
    expect(q(out).off).toBe('woodwork,finish');
    expect(q(out).a).toBe('34');
  });

  it('들어올 때 붙어 있던 utm 은 이번 공유 값으로 바뀌고 다른 utm_* 는 지운다', () => {
    const out = withShareUtm('https://ulmadna.com/ask/abc?utm_source=naver&utm_medium=cpc&utm_term=x&utm_content=y&z=1', 'webshare', 'ask');
    const p = q(out);
    expect(p).toEqual({ z: '1', utm_source: 'share', utm_medium: 'webshare', utm_campaign: 'ask' });
  });

  it('두 번 붙여도 한 벌만 남는다', () => {
    const once = withShareUtm('https://ulmadna.com/blog/a', 'copy', 'blog');
    const twice = withShareUtm(once, 'kakao', 'blog');
    expect(new URL(twice).searchParams.getAll('utm_source')).toEqual(['share']);
    expect(q(twice).utm_medium).toBe('kakao');
  });

  it('상대 주소는 base 로 읽는다', () => {
    expect(withShareUtm('/calc/tile/result?d=1', 'copy', 'calc', 'https://ulmadna.com')).toBe(
      'https://ulmadna.com/calc/tile/result?d=1&utm_source=share&utm_medium=copy&utm_campaign=calc',
    );
  });

  it('읽을 수 없는 주소·http 가 아닌 주소·모르는 이름은 원래 값 그대로', () => {
    expect(withShareUtm('not a url', 'copy', 'blog')).toBe('not a url');
    expect(withShareUtm('tel:01000000000', 'copy', 'blog')).toBe('tel:01000000000');
    expect(withShareUtm('https://ulmadna.com/', 'email' as never, 'blog')).toBe('https://ulmadna.com/');
    expect(withShareUtm('https://ulmadna.com/', 'copy', 'user123' as never)).toBe('https://ulmadna.com/');
  });
});

describe('shareCampaignForPath', () => {
  it('경로 첫 칸으로 페이지 종류를 정한다', () => {
    expect(shareCampaignForPath('/blog/x')).toBe('blog');
    expect(shareCampaignForPath('/calc/tile-pro')).toBe('calc');
    expect(shareCampaignForPath('/ask/123-abc')).toBe('ask');
    expect(shareCampaignForPath('/sise')).toBe('sise');
    expect(shareCampaignForPath('/')).toBe('home');
    expect(shareCampaignForPath('/about')).toBe('home');
    expect(shareCampaignForPath('')).toBe('home');
  });
});
