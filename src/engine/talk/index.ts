import { COMPANY_TALK } from './companyTalk';
import { COMPANY_TALK2 } from './companyTalk2';
import { ETF_TALK } from './etfTalk';
import { FEAT_TALK } from './featTalk';
import { FILING_TALK } from './filingTalk';
import { MARKET_TALK } from './marketTalk';
import { MARKET_TALK2 } from './marketTalk2';
import { SAY_MORE } from './sayMore';
import { RECORD_TALK } from './recordTalk';
import { REST_TALK } from './restTalk';
import { READ_TALK } from './readTalk';
import { STORY_TALK } from './storyTalk';
import { TALK_MORE } from './talkMore';
import { WORLD_TALK } from './worldTalk';
import { DARK_TALK } from '../dark/talk';
import { parseTalk, type Kind } from './dsl';

export const KINDS: Record<string, Kind> = parseTalk([COMPANY_TALK, COMPANY_TALK2, WORLD_TALK, MARKET_TALK, MARKET_TALK2, TALK_MORE, SAY_MORE, STORY_TALK, READ_TALK, REST_TALK, FEAT_TALK, RECORD_TALK, FILING_TALK, ETF_TALK, DARK_TALK].join('\n'));
