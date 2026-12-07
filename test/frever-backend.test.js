import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { startTestServer, login, authedGet, PASSWORD1, PASSWORD2 } from './helpers.js';
import { decodeStartPack } from '../src/protobuf.js';
import { setPublicBaseUrl } from '../src/models.js';

let ctx;
let token1;
let token2;

before(async () => {
  ctx = await startTestServer();
  const res1 = await login(ctx.baseUrl, 'creator1', PASSWORD1);
  assert.equal(res1.response.status, 200);
  token1 = res1.json.access_token;

  const res2 = await login(ctx.baseUrl, 'creator2', PASSWORD2);
  assert.equal(res2.response.status, 200);
  token2 = res2.json.access_token;
});

after(async () => {
  await ctx.close();
});

describe('StartPack JSON and Protobuf negotiation', () => {
  test('GET /api/start-pack/metadata returns JSON and valid Protobuf', async () => {
    const jsonRes = await authedGet(ctx.baseUrl, token1, '/api/start-pack/metadata');
    assert.equal(jsonRes.status, 200);
    assert.match(jsonRes.headers.get('content-type'), /application\/json/);
    const jsonBody = await jsonRes.json();
    assert.ok(Array.isArray(jsonBody.WardrobeCategories));
    assert.ok(jsonBody.WardrobeCategories.length > 0);
    assert.ok(Array.isArray(jsonBody.Genders));

    const protoRes = await fetch(`${ctx.baseUrl}/api/start-pack/metadata`, {
      headers: {
        authorization: `Bearer ${token1}`,
        accept: 'application/vnd.google.protobuf'
      }
    });
    assert.equal(protoRes.status, 200);
    assert.equal(protoRes.headers.get('content-type'), 'application/vnd.google.protobuf');
    const buf = Buffer.from(await protoRes.arrayBuffer());
    assert.ok(buf.length > 20);
    const decoded = decodeStartPack('frever.startpack.metadata.MetadataPack', buf);
    assert.ok(Array.isArray(decoded.wardrobeCategories || decoded.wardrobe_categories));
  });

  test('GET /api/start-pack/pre-fetch returns PreFetchPack JSON and Protobuf', async () => {
    const jsonRes = await authedGet(ctx.baseUrl, token1, '/api/start-pack/pre-fetch');
    assert.equal(jsonRes.status, 200);
    const jsonBody = await jsonRes.json();
    assert.ok(Array.isArray(jsonBody.SetLocationBundles));

    const protoRes = await fetch(`${ctx.baseUrl}/api/start-pack/pre-fetch`, {
      headers: {
        authorization: `Bearer ${token1}`,
        accept: 'application/vnd.google.protobuf'
      }
    });
    assert.equal(protoRes.status, 200);
    assert.equal(protoRes.headers.get('content-type'), 'application/vnd.google.protobuf');
    const buf = Buffer.from(await protoRes.arrayBuffer());
    const decoded = decodeStartPack('frever.startpack.prefetch.PreFetchPack', buf);
    assert.equal(typeof decoded, 'object');
  });

  test('GET /api/start-pack/default-user-assets returns user characters and assets in JSON and Protobuf', async () => {
    const jsonRes = await authedGet(ctx.baseUrl, token1, '/api/start-pack/default-user-assets');
    assert.equal(jsonRes.status, 200);
    const jsonBody = await jsonRes.json();
    assert.ok(Array.isArray(jsonBody.UserCharacters));
    assert.ok(jsonBody.UserCharacters.length >= 1);
    assert.ok(Array.isArray(jsonBody.PurchasedAssetsData.Wardrobes));

    const protoRes = await fetch(`${ctx.baseUrl}/api/start-pack/default-user-assets`, {
      headers: {
        authorization: `Bearer ${token1}`,
        accept: 'application/vnd.google.protobuf'
      }
    });
    assert.equal(protoRes.status, 200);
    assert.equal(protoRes.headers.get('content-type'), 'application/vnd.google.protobuf');
    const buf = Buffer.from(await protoRes.arrayBuffer());
    assert.ok(buf.length > 0);
    const decoded = decodeStartPack('frever.startpack.userassets.DefaultUserAssets', buf);
    assert.ok(decoded.mainCharacterId || decoded.main_character_id);
  });
});

describe('Account registration, Admin privileges, unlimited alts, and switching', () => {
  test('Default server starts with zero accounts and never seeds fffoxie or friend', async () => {
    const defaultServer = await startTestServer({ seed: { user1: process.env.FREVERS_USER1 || '', user2: process.env.FREVERS_USER2 || '' } });
    try {
      const listed = await (await fetch(`${defaultServer.baseUrl}/Account/List`)).json();
      assert.deepEqual(listed.accounts, []);
      const legacy1 = await login(defaultServer.baseUrl, 'fffoxie', 'anything');
      const legacy2 = await login(defaultServer.baseUrl, 'friend', 'anything');
      assert.equal(legacy1.response.status, 400);
      assert.equal(legacy2.response.status, 400);
    } finally {
      await defaultServer.close();
      setPublicBaseUrl(ctx.baseUrl);
    }
  });

  test('POST /Account/ValidateRegistrationInfo, SuggestNicknames, Register, unlimited alts, and Switch', async () => {
    const valTaken = await fetch(`${ctx.baseUrl}/Account/ValidateRegistrationInfo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userName: 'creator1' })
    });
    assert.equal(valTaken.status, 200);
    assert.equal((await valTaken.json()).IsValid, false);

    const valFree = await fetch(`${ctx.baseUrl}/Account/ValidateRegistrationInfo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userName: 'newlocaluser' })
    });
    assert.equal((await valFree.json()).IsValid, true);

    const suggRes = await fetch(`${ctx.baseUrl}/Account/SuggestNicknames?count=3`, { method: 'POST' });
    assert.equal(suggRes.status, 200);
    const suggestions = await suggRes.json();
    assert.equal(suggestions.length, 3);

    const regRes = await fetch(`${ctx.baseUrl}/Account/Register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userName: 'newlocaluser', password: 'SecretPassword123', country: 'SE' })
    });
    assert.equal(regRes.status, 200);
    const regJson = await regRes.json();
    assert.ok(regJson.access_token);

    const claims = JSON.parse(Buffer.from(regJson.access_token.split('.')[1], 'base64url').toString());
    assert.equal(claims.Admin, true);
    assert.equal(claims.Employee, true);
    assert.equal(claims.Moderator, true);

    const meRes = await authedGet(ctx.baseUrl, regJson.access_token, '/api/me');
    assert.equal(meRes.status, 200);
    const me = await meRes.json();
    assert.equal(me.Nickname, 'newlocaluser');
    assert.equal(me.IsAdmin, true);
    assert.equal(me.IsEmployee, true);
    assert.equal(me.IsStarCreator, true);
    assert.ok(me.MainCharacterId > 0);

    // Create multiple unlimited alts
    const altTokens = [];
    for (let i = 1; i <= 4; i += 1) {
      const altRes = await fetch(`${ctx.baseUrl}/Account/RegisterTemporaryAccount`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ createNew: true })
      });
      assert.equal(altRes.status, 200);
      const altJson = await altRes.json();
      altTokens.push(altJson.access_token);
    }
    const altMe = await (await authedGet(ctx.baseUrl, altTokens[3], '/api/me')).json();
    assert.equal(altMe.IsAdmin, true);
    assert.match(altMe.Nickname, /^alt_\d+$/);

    // Easy account switching via /Account/Switch
    const switchToAlt2 = await fetch(`${ctx.baseUrl}/Account/Switch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'alt_2' })
    });
    assert.equal(switchToAlt2.status, 200);
    const switchedJson = await switchToAlt2.json();
    assert.equal(switchedJson.activeAccount.username, 'alt_2');
    assert.equal(switchedJson.activeAccount.isAdmin, true);
    const switchedMe = await (await authedGet(ctx.baseUrl, switchedJson.access_token, '/api/me')).json();
    assert.equal(switchedMe.Nickname, 'alt_2');
  });

  test('PUT /api/me, balance initialization, follow/unfollow, and block/unblock', async () => {
    const updateRes = await fetch(`${ctx.baseUrl}/api/me`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
      body: JSON.stringify({ Bio: 'Local creator bio' })
    });
    assert.equal(updateRes.status, 200);
    assert.equal((await updateRes.json()).Bio, 'Local creator bio');

    const initBalRes = await fetch(`${ctx.baseUrl}/api/me/balance/initial`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(initBalRes.status, 204);
    const bal = await (await authedGet(ctx.baseUrl, token1, '/api/me/balance')).json();
    assert.equal(bal.SoftCurrencyAmount, 100000);
    assert.equal(bal.HardCurrencyAmount, 100000);

    // Follow & mutual follow -> friends
    const follow12 = await fetch(`${ctx.baseUrl}/api/group/2/follower`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(follow12.status, 200);
    const p2 = await follow12.json();
    assert.equal(p2.YouFollowUser, true);
    assert.equal(p2.KPI.FollowersCount, 1);

    await fetch(`${ctx.baseUrl}/api/group/1/follower`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token2}` }
    });
    const friends = await (await authedGet(ctx.baseUrl, token1, '/api/group/1/friends')).json();
    assert.equal(friends.length, 1);
    assert.equal(friends[0].MainGroupId, 2);

    // Block & unblock
    const blockRes = await fetch(`${ctx.baseUrl}/api/group/block/2`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(blockRes.status, 204);
    const blockedList = await (await authedGet(ctx.baseUrl, token1, '/api/group/blocked-users')).json();
    assert.equal(blockedList.length, 1);

    const unblockRes = await fetch(`${ctx.baseUrl}/api/group/unblock/2`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(unblockRes.status, 204);
    const unfollowRes = await fetch(`${ctx.baseUrl}/api/group/2/follower`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(unfollowRes.status, 204);
  });
});

describe('Characters, Outfits, Levels, and Assets CRUD', () => {
  test('Character, Outfit, and Level save/get/rename/delete flows', async () => {
    const createChar = await fetch(`${ctx.baseUrl}/api/character`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
      body: JSON.stringify({ Name: 'Neon Dancer', GenderId: 1, WardrobeIds: [1001, 1002] })
    });
    assert.equal(createChar.status, 200);
    const charObj = await createChar.json();
    assert.equal(charObj.Name, 'Neon Dancer');

    const renameRes = await fetch(`${ctx.baseUrl}/api/character/${charObj.Id}/name/Cyber%20Dancer`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(renameRes.status, 204);
    const getChar = await (await authedGet(ctx.baseUrl, token1, `/api/character/${charObj.Id}`)).json();
    assert.equal(getChar.Name, 'Cyber Dancer');

    const createOutfit = await fetch(`${ctx.baseUrl}/api/outfit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
      body: JSON.stringify({ Name: 'Stage Look', WardrobeIds: [1001, 1003] })
    });
    assert.equal(createOutfit.status, 200);
    const outfitObj = await createOutfit.json();
    assert.equal(outfitObj.Name, 'Stage Look');
    const outfits = await (await authedGet(ctx.baseUrl, token1, '/api/outfit')).json();
    assert.ok(outfits.some((o) => o.Id === outfitObj.Id));

    const saveLevel = await fetch(`${ctx.baseUrl}/api/level`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
      body: JSON.stringify({ Description: 'First Draft', Event: [{ Id: 1, Length: 5000 }] })
    });
    assert.equal(saveLevel.status, 200);
    const levelObj = await saveLevel.json();
    assert.equal(levelObj.Description, 'First Draft');
    assert.equal(levelObj.Event.length, 1);

    const drafts = await (await authedGet(ctx.baseUrl, token1, '/api/level/drafts')).json();
    assert.ok(drafts.some((d) => d.Id === levelObj.Id));

    const delLevel = await fetch(`${ctx.baseUrl}/api/level/${levelObj.Id}/mark-deleted`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(delLevel.status, 204);
    const restoreLevel = await fetch(`${ctx.baseUrl}/api/level/${levelObj.Id}/restore-deleted`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(restoreLevel.status, 204);
  });

  test('Wardrobe, SetLocation, BodyAnimation, Localization CSV, EditorSettings, and Season endpoints', async () => {
    const wardrobesRes = await fetch(`${ctx.baseUrl}/api/assets/wardrobe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
      body: JSON.stringify({ Skip: 0, Take: 10 })
    });
    assert.equal(wardrobesRes.status, 200);
    assert.ok((await wardrobesRes.json()).length >= 5);

    const setLocRes = await fetch(`${ctx.baseUrl}/api/assets/SetLocation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
      body: JSON.stringify({ Skip: 0, Take: 10 })
    });
    assert.equal(setLocRes.status, 200);
    assert.ok((await setLocRes.json()).length >= 4);

    const csvRes = await authedGet(ctx.baseUrl, token1, '/api/localization/en/for-start-up');
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type'), /text\/csv/);
    const csvText = await csvRes.text();
    assert.match(csvText, /Key,en/);

    const editorRes = await (await authedGet(ctx.baseUrl, token1, '/api/editor-settings/default')).json();
    assert.equal(editorRes.LevelEditorSettings.ShowTemplateButton, true);
    assert.equal(editorRes.LevelEditorSettings.RagdollSettings.AllowRagdollButton, true);
    assert.equal(editorRes.LevelEditorSettings.RagdollSettings.RagdollAnimationId, 9001);

    const animsRes = await (
      await fetch(`${ctx.baseUrl}/api/assets/BodyAnimation`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ Skip: 0, Take: 50, Name: 'ragdoll' })
      })
    ).json();
    assert.ok(animsRes.some((a) => a.Name === 'anim_ragdoll_fall' && a.IsRagdoll === true));

    const rewardRes = await fetch(`${ctx.baseUrl}/api/gamification/reward/daily-quest/1`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token1}` }
    });
    assert.equal(rewardRes.status, 200);
    assert.equal((await rewardRes.json()).SoftCurrency, 1000);
  });

  test('Full FriendFactory catalog & free Coins/Gems/Season Pass/Deals endpoints', async () => {
    const hasVendorCatalog = fs.existsSync(path.resolve('src/data/frever-open-catalog.json'));
    const meta = await (await authedGet(ctx.baseUrl, token1, '/api/start-pack/metadata')).json();
    assert.equal(meta.WardrobeCategories.length, 13);
    assert.ok(meta.FeatureFlags.some((f) => f.Key === 'enable_studio_ragdoll' && f.Enabled === true));

    const defaults = await (await authedGet(ctx.baseUrl, token1, '/api/start-pack/default-user-assets')).json();
    if (hasVendorCatalog) {
      assert.ok(meta.GlobalUmaBundles.length >= 100);
      assert.ok(defaults.PurchasedAssetsData.Wardrobes.length >= 3000);
      assert.ok(defaults.PurchasedAssetsData.BodyAnimations.length >= 1400);
      assert.ok(defaults.PurchasedAssetsData.SetLocations.length >= 6);
    } else {
      assert.ok(defaults.PurchasedAssetsData.Wardrobes.length >= 5);
      assert.ok(defaults.PurchasedAssetsData.BodyAnimations.length >= 5);
      assert.ok(defaults.PurchasedAssetsData.SetLocations.length >= 4);
    }

    // Filter wardrobes (all free)
    const wardrobes = await (
      await fetch(`${ctx.baseUrl}/api/assets/wardrobe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ Skip: 0, Take: 20 })
      })
    ).json();
    assert.ok(wardrobes.length > 0);
    if (wardrobes[0].AssetOffer) {
      assert.equal(wardrobes[0].AssetOffer.SoftCurrencyPrice, 0);
      assert.equal(wardrobes[0].AssetOffer.IsPurchased, true);
    }

    // Free offers, Season Pass, Coins/Gems grants & Deals
    const offers = await (await authedGet(ctx.baseUrl, token1, '/api/in-app-purchase/offers')).json();
    assert.ok(offers.InAppProducts.some((p) => p.IsFree && p.ReferencePriceUsdCents === 0));

    const season = await (await authedGet(ctx.baseUrl, token1, '/api/gamification/current-season')).json();
    assert.equal(season.PremiumPrice, 0);
    assert.equal(season.UserSeason.IsPremium, true);

    const prem = await (
      await fetch(`${ctx.baseUrl}/api/gamification/premium`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${token1}` }
      })
    ).json();
    assert.equal(prem.IsPremium, true);

    const iapComplete = await (
      await fetch(`${ctx.baseUrl}/api/in-app-purchase/complete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ InAppProductOfferKey: 'frevers.gems.100k' })
      })
    ).json();
    assert.equal(iapComplete.Ok, true);
    assert.ok(iapComplete.UserBalance.HardCurrencyAmount >= 100000);

    const deals = await (await authedGet(ctx.baseUrl, token1, '/api/deals')).json();
    assert.ok(deals.length > 0);
    assert.equal(deals[0].SoftCurrencyPrice, 0);
    const dealBuy = await (
      await fetch(`${ctx.baseUrl}/api/deals/${deals[0].AssetOfferId}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token1}` }
      })
    ).json();
    assert.equal(dealBuy.Ok, true);
  });
});

describe('Local Storage, Video Feed, Crews, Chat, and Notifications', () => {
  test('Local binary file upload/download and Video upload/like/comment lifecycle', async () => {
    const initFile = await (
      await fetch(`${ctx.baseUrl}/api/file/upload`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token1}` }
      })
    ).json();
    assert.ok(initFile.UploadUrl);

    const binaryPayload = Buffer.from([0x00, 0x01, 0x02, 0x46, 0x52, 0x45, 0x56]);
    const putRes = await fetch(initFile.UploadUrl, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: binaryPayload
    });
    assert.equal(putRes.status, 200);

    const storageLookup = await (
      await fetch(`${ctx.baseUrl}/api/StorageFile`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ Key: initFile.Key })
      })
    ).json();
    const downloadRes = await fetch(storageLookup.Url);
    assert.equal(downloadRes.status, 200);
    assert.deepEqual(Buffer.from(await downloadRes.arrayBuffer()), binaryPayload);

    const preUpload = await (await authedGet(ctx.baseUrl, token1, '/api/File/PreUploadingUrl')).json();
    assert.ok(preUpload.UploadUrl);

    const transcodeInit = await (
      await fetch(`${ctx.baseUrl}/transcoding/upload`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token1}` }
      })
    ).json();
    assert.ok(transcodeInit.TranscodingId);

    const transcodeDone = await (
      await fetch(`${ctx.baseUrl}/transcoding/transcode`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ TranscodingId: transcodeInit.TranscodingId })
      })
    ).json();
    assert.equal(transcodeDone.Ok, true);

    const initVideo = await (
      await fetch(`${ctx.baseUrl}/video/upload`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token1}` }
      })
    ).json();
    const videoId = await (
      await fetch(`${ctx.baseUrl}/video/upload/${initVideo.UploadId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ Description: 'Local Studio Clip #frever', DurationSec: 12 })
      })
    ).json();
    assert.equal(typeof videoId, 'number');
    assert.ok(videoId > 0);

    const completeVideo = await (await authedGet(ctx.baseUrl, token1, `/video/${videoId}`)).json();
    assert.equal(completeVideo.Description, 'Local Studio Clip #frever');

    const playerUrlText = await (await authedGet(ctx.baseUrl, token1, `/video/${videoId}/player-url`)).text();
    assert.match(playerUrlText, /^http:\/\//);

    const viewInfo = await (await authedGet(ctx.baseUrl, token1, `/video/${videoId}/view`)).json();
    assert.equal(viewInfo.Id, videoId);
    assert.ok(viewInfo.SharingUrl);

    const shareRes = await fetch(`${ctx.baseUrl}/video/share/v-${videoId}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token2}` }
    });
    assert.equal(shareRes.status, 204);

    const trending = await (await authedGet(ctx.baseUrl, token2, '/video/trending')).json();
    assert.ok(trending.some((v) => v.Id === videoId));

    const liked = await (
      await fetch(`${ctx.baseUrl}/video/${videoId}/like`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token2}` }
      })
    ).json();
    assert.equal(liked.KPI.Likes, 1);
    assert.equal(liked.LikedByCurrentUser, true);

    const commentRes = await fetch(`${ctx.baseUrl}/video/${videoId}/comment`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token2}` },
      body: JSON.stringify({ Text: 'Awesome clip!' })
    });
    assert.equal(commentRes.status, 200);
    const comments = await (await authedGet(ctx.baseUrl, token1, `/video/${videoId}/comment/root`)).json();
    assert.equal(comments.length, 1);
    assert.equal(comments[0].Text, 'Awesome clip!');

    // User 1 should have received NewLike and NewComment notifications
    const notifs = await (await authedGet(ctx.baseUrl, token1, '/api/notifications')).json();
    assert.ok(notifs.some((n) => n.Type === 'NewLike'));
    assert.ok(notifs.some((n) => n.Type === 'NewComment'));
  });

  test('Crew and Chat lifecycle', async () => {
    const crews = await (await authedGet(ctx.baseUrl, token1, '/api/crew/top')).json();
    assert.ok(crews.length >= 1);

    const crewChat = await (await authedGet(ctx.baseUrl, token1, '/api/crew/my/chat')).json();
    assert.ok(crewChat.Id > 0);

    const privateChat = await (await authedGet(ctx.baseUrl, token1, '/api/chat/private/2')).json();
    assert.ok(privateChat.Id > 0);

    const sentMsg = await (
      await fetch(`${ctx.baseUrl}/api/chat/${privateChat.Id}/message`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ Text: 'Hey friend, ready to film?' })
      })
    ).json();
    assert.equal(sentMsg.Text, 'Hey friend, ready to film?');

    const unread = await (await authedGet(ctx.baseUrl, token2, '/api/chat/message/unread/count')).json();
    assert.ok(unread >= 1);

    const messages = await (await authedGet(ctx.baseUrl, token2, `/api/chat/${privateChat.Id}/message`)).json();
    assert.equal(messages[0].Text, 'Hey friend, ready to film?');
  });
});
