
import { WordPressConfig, ShortsScriptResponse } from "./types";

/**
 * Safer btoa implementation for cross-browser and Unicode support
 */
const safeBtoa = (str: string) => {
  try {
    return btoa(unescape(encodeURIComponent(str)));
  } catch (e) {
    return btoa(str);
  }
};

export const postToWordPress = async (
  config: WordPressConfig,
  data: ShortsScriptResponse,
  imageBlobs: { [key: number]: Blob },
  audioBlob?: Blob,
  youtubeUrl?: string,
  category?: string
) => {
  const { url, username, appPassword } = config;
  const baseUrl = url.endsWith('/') ? url.slice(0, -1) : url;
  
  // Use safer btoa for authentication header
  const authHeader = safeBtoa(`${username}:${appPassword}`);
  const headers = {
    'Authorization': `Basic ${authHeader}`
  };

  // Helper to resolve tag names to IDs
  const resolveTags = async (tagNames: string[]) => {
    const tagIds: number[] = [];
    for (const name of tagNames) {
      const trimmedName = name.trim();
      if (!trimmedName) continue;
      
      try {
        // 1. Search for existing tag
        const searchRes = await fetch(`${baseUrl}/wp-json/wp/v2/tags?search=${encodeURIComponent(trimmedName)}`, { headers });
        if (searchRes.ok) {
          const existingTags = await searchRes.json();
          const exactMatch = existingTags.find((t: any) => t.name.toLowerCase() === trimmedName.toLowerCase());
          if (exactMatch) {
            tagIds.push(exactMatch.id);
            continue;
          }
        }
        
        // 2. Create new tag if not found
        const createRes = await fetch(`${baseUrl}/wp-json/wp/v2/tags`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmedName })
        });
        if (createRes.ok) {
          const newTag = await createRes.json();
          tagIds.push(newTag.id);
        }
      } catch (e) {
        console.warn(`Failed to resolve tag: ${trimmedName}`, e);
      }
    }
    return tagIds;
  };

  // Helper to create a native WordPress YouTube embed block
  const getYoutubeEmbedHtml = (url: string) => {
    return `<!-- wp:embed {"url":"${url}","type":"video","providerNameSlug":"youtube","responsive":true} -->
<figure class="wp-block-embed is-type-video is-provider-youtube wp-block-embed-youtube"><div class="wp-block-embed__wrapper">
${url}
</div></figure>
<!-- /wp:embed -->`;
  };

  // 1. Fetch categories and resolve tags
  let categoryId: number | undefined;
  let tagIds: number[] = [];
  try {
    const [catRes, resolvedTags] = await Promise.all([
      fetch(`${baseUrl}/wp-json/wp/v2/categories?per_page=100`, { headers }),
      resolveTags(data.tags || [])
    ]);
    
    if (catRes.ok) {
      const categories = await catRes.json();
      // Try to find a match by name (case-insensitive)
      const match = categories.find((c: any) => 
        c.name.toLowerCase() === category?.toLowerCase() ||
        (category === '문화' && c.name === '연예') || // Fallback for Culture/Entertainment
        (category === '과학/IT' && c.name === 'tech')
      );
      if (match) categoryId = match.id;
    }
    tagIds = resolvedTags;
  } catch (e) {
    console.warn("Failed to fetch categories or resolve tags, defaulting to WordPress default.");
  }

  // 2. Upload images as media
  const uploadedMediaIds: { [key: number]: string } = {};

  try {
    for (const [idx, blob] of Object.entries(imageBlobs)) {
      const formData = new FormData();
      formData.append('file', blob, `shorts_image_${idx}.png`);
      
      const mediaRes = await fetch(`${baseUrl}/wp-json/wp/v2/media`, {
        method: 'POST',
        headers,
        body: formData
      });
      
      if (!mediaRes.ok) {
        const err = await mediaRes.json();
        console.error("Media Upload Error:", err);
        // Continue anyway, maybe some images fail but we can still post text
        continue;
      }

      const mediaJson = await mediaRes.json();
      if (mediaJson.source_url) {
        uploadedMediaIds[parseInt(idx)] = mediaJson.source_url;
      }
    }
  } catch (e) {
    console.warn("Media upload partially failed, proceeding to post creation.");
  }

  // 3. Prepare Post Content (HTML)
  let postContent = '';

  if (category) {
    postContent += `<p><span style="background-color: #f43f5e; color: white; padding: 4px 12px; border-radius: 999px; font-weight: bold; font-size: 14px;">${category}</span></p>`;
  }

  if (youtubeUrl) {
    postContent += `<h2>이지뉴스 유튜브</h2>${getYoutubeEmbedHtml(youtubeUrl)}<hr>`;
  }

  data.script.forEach((step, idx) => {
    // Removed [step.time] from the header as requested
    postContent += `<h3>${step.narration}</h3>`;
    if (uploadedMediaIds[idx]) {
      postContent += `<p><img src="${uploadedMediaIds[idx]}" alt="Scene Image ${idx + 1}" style="max-width:100%; height:auto; border-radius: 12px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);" /></p>`;
    }
    // Removed visual guide section as requested
    postContent += `<hr>`;
  });

  // 4. Create the Post (Try 'publish', fallback to 'draft')
  const createPost = async (status: 'publish' | 'draft') => {
    const postData: any = {
      title: data.titles[0] || 'Viral Shorts Script',
      content: postContent,
      status: status
    };

    if (categoryId) {
      postData.categories = [categoryId];
    }

    if (tagIds.length > 0) {
      postData.tags = tagIds;
    }

    return await fetch(`${baseUrl}/wp-json/wp/v2/posts`, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(postData)
    });
  };

  let postRes = await createPost('publish');

  // Handle "rest_cannot_edit" error - standard permission issue
  if (postRes.status === 403 || postRes.status === 401) {
    const errorData = await postRes.json();
    if (errorData.code === 'rest_cannot_edit' || errorData.message.includes('사용자로써')) {
      console.warn("Permission denied for 'publish' status. Retrying with 'draft'...");
      postRes = await createPost('draft');
    }
  }

  if (!postRes.ok) {
    const errorData = await postRes.json();
    let friendlyMessage = errorData.message || 'WordPress 포스팅에 실패했습니다.';
    
    if (errorData.code === 'rest_cannot_edit') {
      friendlyMessage = "권한 오류: 워드프레스 사용자 등급이 '편집자(Editor)' 또는 '관리자(Administrator)' 이상인지 확인해주세요. 현재 등급으로는 글을 발행할 수 없습니다.";
    } else if (postRes.status === 401) {
      friendlyMessage = "인증 오류: 워드프레스 사용자명 또는 '애플리케이션 비밀번호'가 올바른지 다시 확인해주세요.";
    }
    
    throw new Error(friendlyMessage);
  }

  return await postRes.json();
};
