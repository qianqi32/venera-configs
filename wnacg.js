class Wnacg extends ComicSource {
    // Note: The fields which are marked as [Optional] should be removed if not used

    // name of the source
    name = "紳士漫畫"

    // unique id of the source
    key = "wnacg"

    version = "1.0.9"

    minAppVersion = "1.0.0"

    // update url
    url = "https://cdn.jsdelivr.net/gh/qianqi32/venera-configs@main/wnacg.js"

    // 域名列表。内置当前发布页的线路（2026-12-21），刷新域名列表后会被替换并持久化
    static domains = [
        "www.wnbooks.shop",
        "www.wndoujin.shop",
        "www.wnacghub.shop",
        "www.wnadult.shop",
    ];

    get domains() {
        let saved = this.loadData('domains')
        let list = Array.isArray(saved) ? saved : Wnacg.domains
        let filtered = list.filter((domain) => !this.isPublicationDomain(String(domain ?? '')))
        return filtered.length > 0 ? filtered : Wnacg.domains
    }

    isPublicationDomain(domain) {
        return /^(?:www\.)?(?:wn(?:acg)?\d+\.link|wnacglink\.(?:com|net))$/i.test(String(domain ?? '').trim())
    }

    contentDomain(domain) {
        domain = String(domain ?? '').trim()
        // This site's bare host redirects POSTs to www. Use one cookie origin.
        return /^(?:wn003\.cfd|wnacg\.com)$/i.test(domain) ? `www.${domain.toLowerCase()}` : domain
    }

    get baseUrl() {
        let selection = this.loadSetting('domainSelection')
        if (selection === undefined || selection === null) selection = 1
        selection = parseInt(selection)
        if (isNaN(selection) || selection < 0) selection = 1

        if (selection === 0) {
            let domain0 = this.loadSetting('domain0')
            if (!domain0 || domain0.trim() === '') {
                throw 'Custom domain is not set'
            }
            return `https://${this.contentDomain(domain0)}`
        }

        let domains = this.domains
        let domain = domains[selection - 1]
        if (!domain) domain = domains[0]
        if (!domain) domain = this.loadSetting('domain0')
        if (!domain || !domain.trim()) {
            throw 'Selected domain is unavailable'
        }
        return `https://${this.contentDomain(domain)}`
    }

    normalizeMirrorDomain(value) {
        let match = String(value || '').trim().match(/^(?:https?:)?\/\/([^\/?#]+)/i)
        if (!match) return ''
        let domain = match[1].replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase()
        // Only keep bare public hostnames. Reject ports, paths, and publication pages.
        if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) return ''
        if (domain.includes('google.cn') || domain.includes('cdn-cgi') ||
            this.isPublicationDomain(domain)) return ''
        return domain
    }

    normalizeMirrorList(values) {
        let domains = []
        let seen = new Set()
        for (let value of (Array.isArray(values) ? values : [])) {
            let domain = this.normalizeMirrorDomain(value)
            if (domain && !seen.has(domain)) {
                seen.add(domain)
                domains.push(domain)
            }
        }
        return domains
    }

    overwriteDomains(domains) {
        let normalized = []
        let seen = new Set()
        for (let item of (Array.isArray(domains) ? domains : [])) {
            let raw = String(item ?? '').trim()
            if (!raw) continue
            let candidate = /^(?:https?:)?\/\//i.test(raw) ? raw : `//${raw}`
            let domain = this.normalizeMirrorDomain(candidate)
            if (domain && !seen.has(domain)) {
                seen.add(domain)
                normalized.push(domain)
            }
        }
        if (normalized.length > 0) {
            Wnacg.domains = normalized.slice(0, 4)
            this.saveData('domains', Wnacg.domains)
        }
    }

    /**
     * 登录 Cookie 使用的域名，同时覆盖裸域名和 www，例如 ".wnacg.com"
     * @param url {string}
     * @returns {string}
     */
    getCookieDomain(url) {
        let host = url.match(/^https?:\/\/([^\/]+)/)[1]
        return "." + host.replace(/^www\./, "")
    }

    /**
     * 清除站点（裸域名和 www）下的所有 Cookie
     * @param url {string}
     */
    clearLoginCookies(url) {
        let domain = this.getCookieDomain(url)
        Network.deleteCookies(`https://${domain.substring(1)}`)
        Network.deleteCookies(`https://www${domain}`)
    }

    /**
     * 用给定的 Cookie 替换站点的登录 Cookie。
     * 必须先清除旧 Cookie：App 保存 Cookie 时若已存在同名 Cookie，会沿用旧 Cookie 的域名
     * @param url {string}
     * @param cookies {{name: string, value: string}[]}
     */
    setLoginCookies(url, cookies) {
        let domain = this.getCookieDomain(url)
        this.clearLoginCookies(url)
        Network.setCookies(`https://${domain.substring(1)}`, cookies.map((c) => new Cookie({
            name: c.name,
            value: c.value,
            domain: domain
        })))
    }

    /**
     * 检查当前域名下是否已登录：未登录时收藏夹页面会跳转到登录页
     * @returns {Promise<boolean>}
     */
    async checkLogin() {
        let res = await Network.get(`${this.baseUrl}/users-addfav-id-210814.html`, { 'cache-time': 'no' })
        if (res.status !== 200) return false
        let body = this.responseText(res.body)
        return !body.includes("login_form")
    }

    // [Optional] account related
    account = {
        /**
         * 网页登录。登录页有滑块验证码，无法直接用账号密码登录。
         * App 在加载漫画源时就读取登录页地址（早于获取域名列表），因此固定使用主站
         */
        loginWithWebview: {
            url: "https://www.wnacg.com/users-login.html",
            /**
             * check login status
             * @param url {string} - current url
             * @param title {string} - current title
             * @returns {boolean} - return true if login success
             */
            checkStatus: (url, title) => {
                // 登录通过 ajax 提交，成功后离开登录/注册页即视为登录完成
                return /^https?:\/\/(www\.)?wnacg\.com(\/|$)/.test(url)
                    && !/users-(login|reg|getpass|check_login)|cdn-cgi/.test(url)
            },
            onLoginSuccess: async () => {
                // App 按当前页面的主机名（www.wnacg.com）保存 Cookie，
                // 改为 ".wnacg.com" 以覆盖裸域名，并复制到当前选择的镜像域名
                let cookies = await Network.getCookies("https://www.wnacg.com") ?? []
                this.setLoginCookies("https://www.wnacg.com", cookies)
                try {
                    if (this.getCookieDomain(this.baseUrl) !== ".wnacg.com") {
                        this.setLoginCookies(this.baseUrl, cookies)
                    }
                } catch (e) {
                    // 未选择可用域名
                }
            },
        },

        loginWithCookies: {
            fields: [
                "Cookie",
            ],
            /**
             * 粘贴浏览器中该站点的完整 Cookie，例如 "a=1; b=2"
             * @param values {string[]} - same order as `fields`
             * @returns {Promise<boolean>}
             */
            validate: async (values) => {
                let text = (values[0] ?? "").trim().replace(/^cookie:\s*/i, "")
                let cookies = []
                for (let part of text.split(";")) {
                    let index = part.indexOf("=")
                    if (index <= 0) {
                        continue
                    }
                    cookies.push({
                        name: part.substring(0, index).trim(),
                        value: part.substring(index + 1).trim()
                    })
                }
                if (cookies.length === 0) {
                    return false
                }
                this.setLoginCookies(this.baseUrl, cookies)
                return await this.checkLogin()
            },
        },

        /**
         * logout function, clear account related data
         */
        logout: () => {
            this.clearLoginCookies("https://www.wnacg.com")
            try {
                this.clearLoginCookies(this.baseUrl)
            } catch (e) {
                // 未选择可用域名
            }
        },

        // {string?} - register url
        registerWebsite: null
    }

    async init() {
        let selection = this.loadSetting('domainSelection')
        if (selection === undefined || selection === null) selection = 1
        selection = Number(selection)
        // A custom domain must not depend on the address publication site.
        if (selection >= 1 && selection <= 4 && this.loadSetting('refreshDomainsOnStart')) {
            await this.refreshDomains(false)
        }
    }

    extractMirrorDomains(html) {
        let domains = []
        let seen = new Set()
        let add = (value) => {
            let domain = this.normalizeMirrorDomain(value)
            if (domain && !seen.has(domain)) {
                seen.add(domain)
                domains.push(domain)
            }
        }

        // The new publication page (wnacglink.com / .net) is rendered by JavaScript.
        // Mirror URLs live in its inline config, not in static <a href> elements.
        let config = String(html ?? '').match(/window\.__INITIAL_CONFIG__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/)
        if (config) {
            try {
                let sites = JSON.parse(config[1]).sites
                if (Array.isArray(sites)) {
                    for (let site of sites) {
                        if (site && typeof site.url === 'string') add(site.url)
                    }
                }
            } catch (e) {
                // Fall through to the legacy link parser below.
            }
        }

        // Keep the old parser as a fallback for the legacy publication page.
        if (domains.length === 0) {
            let document = new HtmlDocument(String(html ?? ''))
            try {
                for (let link of document.querySelectorAll("a[href]")) {
                    let href = link.attributes["href"]
                    if (href) add(href)
                }
            } finally {
                document.dispose()
            }
        }
        return domains
    }

    /**
     * 从发布页获取线路域名。优先读同目录 config.json，失败或无有效域名时回退到首页
     * 的 window.__INITIAL_CONFIG__ 或旧版 <a href> 链接。
     * @param releaseUrl {string} - 发布页地址，不带结尾的 "/"
     * @returns {Promise<string[]>} - 标准化后的域名列表
     */
    async fetchReleaseSites(releaseUrl) {
        let base = String(releaseUrl ?? '').replace(/\/+$/, '')
        try {
            let res = await Network.get(`${base}/config.json`, { 'cache-time': 'no' })
            this.checkChallenge('', res.headers)
            if (res.status === 200) {
                let body = this.responseText(res.body)
                this.checkChallenge(body)
                let sites = JSON.parse(body).sites
                if (Array.isArray(sites)) {
                    let domains = this.normalizeMirrorList(sites.map((site) => site && site.url))
                    if (domains.length > 0) {
                        return domains
                    }
                }
            }
        } catch (e) {
            // config.json 不可用或格式变化，回退到页面内联配置/链接解析
        }

        let res = await Network.get(`${base}/`, { 'cache-time': 'no' })
        this.checkChallenge('', res.headers)
        if (res.status !== 200) {
            throw `Invalid Status Code ${res.status}`
        }
        let html = this.responseText(res.body)
        this.checkChallenge(html)
        return this.extractMirrorDomains(html)
    }

    /**
     * 刷新域名列表
     * @param showConfirmDialog {boolean}
     */
    async refreshDomains(showConfirmDialog) {
        // 发布页，依次尝试，前一个取不到域名时使用下一个（备用）
        let releaseUrls = ["https://wnacglink.com", "https://wnacglink.net"]
        let title = ""
        let message = ""
        let domains = []
        let failures = []

        for (let releaseUrl of releaseUrls) {
            try {
                domains = await this.fetchReleaseSites(releaseUrl)
                if (domains.length > 0) {
                    title = "Update Success"
                    message = "Fetched: \n\n"
                    break
                }
                failures.push(`${releaseUrl}: No domain links found`)
            } catch (e) {
                failures.push(`${releaseUrl}: ${e}`)
            }
        }

        if (domains.length === 0) {
            if (!showConfirmDialog) {
                // 启动时静默保留现有/内置域名，避免发布页波动导致无法进入漫画源
                return
            }
            let failure = failures.length > 0 ? failures.join('\n') : 'No domain links found'
            title = "Update Failed"
            message = `Could not fetch domains:\n${failure}\nKeeping the saved list.\n\n`
            domains = this.domains
        }

        for (let i = 0; i < domains.length; i++) {
            message = message + `URL ${i + 1}: ${domains[i]}\n`
        }
        message = message + `\n Total: ${domains.length} URLs\n\n Re-enter page to refresh`

        if (showConfirmDialog) {
            UI.showDialog(
                title,
                message,
                [
                    {
                        text: "Cancel",
                        callback: () => { }
                    },
                    {
                        text: "Apply",
                        callback: () => this.overwriteDomains(domains)
                    }
                ]
            )
        } else {
            this.overwriteDomains(domains)
        }
    }

    absoluteUrl(value, base = this.baseUrl) {
        value = String(value || '').trim()
        if (/^https?:\/\//i.test(value)) return value
        // The site's detail cover currently starts with four slashes.
        if (/^\/{2,}/.test(value)) return 'https://' + value.replace(/^\/+/, '')
        if (!value || /^[a-z][a-z0-9+.-]*:/i.test(value)) throw 'Invalid image or link URL'
        return base + (value.startsWith('/') ? '' : '/') + value
    }

    responseText(body) {
        if (typeof body === 'string') return body
        if (body === undefined || body === null) throw 'Invalid empty response body'
        // Native Venera can return bytes from its shared GET cache even for get().
        return Convert.decodeUtf8(body)
    }

    checkChallenge(body, headers = {}) {
        let challenged = Object.entries(headers || {}).some(([name, value]) =>
            name.toLowerCase() === 'cf-mitigated' && String(value).toLowerCase().includes('challenge'))
        if (challenged || /cf-chl-|challenge-platform|<title>\s*Just a moment/i.test(body)) {
            throw 'Cloudflare challenge: open the site in a browser'
        }
    }

    async getPage(url, headers = {}) {
        let res = await Network.get(url, headers)
        this.checkChallenge('', res.headers)
        if (res.status !== 200) throw `Invalid Status Code ${res.status}`
        let body = this.responseText(res.body)
        this.checkChallenge(body)
        return body
    }

    maxPage(document, current = 1) {
        let pages = current
        for (let e of document.querySelectorAll('div.f_left.paginator a, div.f_left.paginator span.thispage')) {
            let text = e.text.trim()
            if (/^\d+$/.test(text)) pages = Math.max(pages, Number(text))
            let match = (e.attributes.href || '').match(/(?:-page-|[?&]p=)(\d+)/)
            if (match) pages = Math.max(pages, Number(match[1]))
        }
        return pages
    }

    chapterLinks(document) {
        let chapters = new Map()
        for (let e of document.querySelectorAll('a[data-chid]')) {
            let id = e.attributes['data-chid']
            if (id && /^\d+$/.test(id) && e.text.trim()) chapters.set(String(id), e.text.trim())
        }
        if (!chapters.size) {
            for (let e of document.querySelectorAll('a.tagshow')) {
                let match = (e.attributes.href || '').match(/-aid-(\d+)/)
                let id = e.attributes['data-chid'] || (match && match[1])
                if (id && /^\d+$/.test(id) && e.text.trim()) chapters.set(String(id), e.text.trim())
            }
        }
        return chapters
    }

    checkFavoriteSession(document) {
        if (document.querySelector('form#login_form, input[name="login_name"]')) throw 'Login expired'
        let notice = document.querySelector('#center_box .title.title_c')
        if (notice && /(?:[沒没]有[權权]限|需要登[錄录入])/.test(notice.text)) throw 'Login expired'
    }

    favoriteFolders(document) {
        this.checkFavoriteSession(document)
        let folders = {}
        for (let e of document.querySelectorAll('a[href]')) {
            let match = (e.attributes.href || '').trim().match(/\/users-users_fav-c-(\d+)\.html$/)
            if (match && e.text.trim() && folders[match[1]] === undefined) folders[match[1]] = e.text.trim()
        }
        if (!Object.keys(folders).length && !document.querySelector('a[href*="favclass"]')) {
            throw 'Invalid favorites folder page'
        }
        folders['0'] = this.translate('All')
        return folders
    }

    async findFavorite(comicId, folderId) {
        let page = 1, maxPage = 1
        do {
            let result = await this.favorites.loadComics(page, folderId)
            let found = result.comics.find((comic) => comic.id === String(comicId))
            if (found) return found
            maxPage = result.maxPage
            page++
        } while (page <= maxPage)
        return null
    }

    parseComic(c) {
        let link = c.querySelector("div.pic_box > a").attributes["href"];
        let id = RegExp("(?<=-aid-)[0-9]+").exec(link)[0];
        let image = this.absoluteUrl(c.querySelector("div.pic_box > a > img").attributes["src"]);
        let name = c.querySelector("div.info > div.title > a").text;
        let info = c.querySelector("div.info > div.info_col").text.trim();
        info = info.replaceAll('\n', '');
        info = info.replaceAll('\t', '');
        return new Comic({
            id: id,
            title: name,
            cover: image,
            description: info,
        })
    }

    // explore page list
    explore = [
        {
            // title of the page.
            // title is used to identify the page, it should be unique
            title: "紳士漫畫",

            /// multiPartPage or multiPageComicList or mixed
            type: "multiPartPage",

            /**
             * load function
             * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
             * @returns {{}}
             * - for `multiPartPage` type, return [{title: string, comics: Comic[], viewMore: string?}]
             * - for `multiPageComicList` type, for each page(1-based), return {comics: Comic[], maxPage: number}
             * - for `mixed` type, use param `page` as index. for each index(0-based), return {data: [], maxPage: number?}, data is an array contains Comic[] or {title: string, comics: Comic[], viewMore: string?}
             */
            load: async (page) => {
                let document = new HtmlDocument(await this.getPage(this.baseUrl))
                try {
                    let titleBlocks = document.querySelectorAll("div.title_sort");
                    let comicBlocks = document.querySelectorAll("div.bodywrap");
                    if (!titleBlocks.length || titleBlocks.length !== comicBlocks.length) {
                        throw "Invalid Page"
                    }
                    let result = []
                    for (let i = 0; i < titleBlocks.length; i++) {
                        let title = titleBlocks[i].querySelector("div.title_h2").text.replaceAll(/\s+/g, '')
                        let link = titleBlocks[i].querySelector("div.r > a").attributes["href"]
                        let comics = []
                        let comicBlock = comicBlocks[i]
                        let comicElements = comicBlock.querySelectorAll("div.gallary_wrap > ul.cc > li")
                        for (let comicElement of comicElements) {
                            comics.push(this.parseComic(comicElement))
                        }
                        result.push({
                            title: title,
                            comics: comics,
                            viewMore: `category:${title}@${link}`
                        })
                    }
                    return result
                } finally {
                    document.dispose()
                }
            }
        }
    ]

    // categories
    category = {
        /// title of the category page, used to identify the page, it should be unique
        title: "紳士漫畫",
        parts: [
            {
                // title of the part
                name: "最新",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["最新"],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: ["/albums.html"],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "同人誌",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["同人誌", "漢化", "日語", "English", "CG畫集", "3D漫畫", "寫真Cosplay"],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-5.html",
                    "/albums-index-cate-1.html",
                    "/albums-index-cate-12.html",
                    "/albums-index-cate-16.html",
                    "/albums-index-cate-2.html",
                    "/albums-index-cate-22.html",
                    "/albums-index-cate-3.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "單行本",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["單行本", "漢化", "日語", "English",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-6.html",
                    "/albums-index-cate-9.html",
                    "/albums-index-cate-13.html",
                    "/albums-index-cate-17.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "雜誌短篇",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["雜誌短篇", "漢化", "日語", "English",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-7.html",
                    "/albums-index-cate-10.html",
                    "/albums-index-cate-14.html",
                    "/albums-index-cate-18.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "韓漫",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["韓漫", "漢化", "生肉",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-19.html",
                    "/albums-index-cate-20.html",
                    "/albums-index-cate-21.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
        ],
        // enable ranking page
        enableRankingPage: true,
    }

    /// category comic loading related
    categoryComics = {
        /**
         * load comics of a category
         * @param category {string} - category name
         * @param param {string?} - category param
         * @param options {string[]} - options from optionList
         * @param page {number} - page number
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (category, param, options, page) => {
            let path = param
            if (page !== 0) {
                if (!path.includes("-")) {
                    path = path.replaceAll(".html", "-.html");
                }
                path = path.replaceAll("index", "");
                let lr = path.split("albums-");
                lr[1] = `index-page-${page}${lr[1]}`;
                path = `${lr[0]}albums-${lr[1]}`;
            }

            let url = this.baseUrl + path
            let document = new HtmlDocument(await this.getPage(url))
            try {
                let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
                let comics = []
                for (let comicElement of comicElements) {
                    comics.push(this.parseComic(comicElement))
                }
                let pages = this.maxPage(document, Math.max(page, 1))
                return {
                    comics: comics,
                    maxPage: pages,
                }
            } finally {
                document.dispose()
            }
        },
        ranking: {
            options: [
                "day-Day",
                "week-Week",
                "month-Month",
            ],
            load: async (option, page) => {
                let url = `${this.baseUrl}/albums-favorite_ranking-type-${option}.html`
                if (page !== 0) {
                    url = `${this.baseUrl}/albums-favorite_ranking-page-${page}-type-${option}.html`
                }

                let document = new HtmlDocument(await this.getPage(url))
                try {
                    let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
                    let comics = []
                    for (let comicElement of comicElements) {
                        comics.push(this.parseComic(comicElement))
                    }
                    let pages = this.maxPage(document, Math.max(page, 1))
                    return {
                        comics: comics,
                        maxPage: pages,
                    }
                } finally {
                    document.dispose()
                }
            }
        }
    }

    /// search related
    search = {
        /**
         * load search result
         * @param keyword {string}
         * @param options {string[]} - options from optionList
         * @param page {number}
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (keyword, options, page) => {
            let url = `${this.baseUrl}/search/?q=${encodeURIComponent(keyword)}&f=_all&s=create_time_DESC&syn=yes`
            if (page !== 0) {
                url += `&p=${page}`
            }
            let document = new HtmlDocument(await this.getPage(url))
            try {
                let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
                let comics = []
                for (let comicElement of comicElements) {
                    comics.push(this.parseComic(comicElement))
                }
                let count = document.querySelector("p.result > b")
                if (!count) throw 'Invalid search page'
                let total = count.text.replaceAll(',', '').trim()
                if (!/^\d+$/.test(total)) throw 'Invalid search count'
                const comicsPerPage = 24
                let pages = Math.ceil(Number(total) / comicsPerPage)
                return {
                    comics: comics,
                    maxPage: pages,
                }
            } finally {
                document.dispose()
            }
        },
    }

    // favorite related
    favorites = {
        // whether support multi folders
        multiFolder: true,
        singleFolderForSingleComic: true,
        isOldToNewSort: true,
        /**
         * add or delete favorite.
         * throw `Login expired` to indicate login expired, App will automatically re-login and re-add/delete favorite
         * @param comicId {string}
         * @param folderId {string}
         * @param isAdding {boolean} - true for add, false for delete
         * @param favoriteId {string?} - [Comic.favoriteId]
         * @returns {Promise<any>} - return any value to indicate success
         */
        addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
            if (isAdding && (!folderId || String(folderId) === '0')) {
                throw 'All is a collection view; select a specific favorite folder'
            }
            if (!isAdding) {
                if (!favoriteId) {
                    let found = await this.findFavorite(comicId, folderId)
                    if (!found) return 'ok'
                    favoriteId = found.favoriteId
                }
                let res = await Network.get(`${this.baseUrl}/users-fav_del-id-${favoriteId}.html?ajax=true&_t=${randomDouble(0, 1)}`, { 'cache-time': 'no' })
                if (res.status !== 200) {
                    throw 'Delete failed'
                }
            } else {
                let res = await Network.post(`${this.baseUrl}/users-save_fav-id-${comicId}.html`, {
                    'content-type': 'application/x-www-form-urlencoded'
                }, `favc_id=${folderId}`)
                if (res.status !== 200) {
                    throw 'Delete failed'
                }
            }
            return 'ok'
        },
        /**
         * load favorite folders.
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * if comicId is not null, return favorite folders which contains the comic.
         * @param comicId {string?}
         * @returns {Promise<{folders: {[p: string]: string}, favorited: string[]}>} - `folders` is a map of folder id to folder name, `favorited` is a list of folder id which contains the comic
         */
        loadFolders: async (comicId) => {
            let document = new HtmlDocument(await this.getPage(`${this.baseUrl}/users-users_fav.html`, { 'cache-time': 'no' }))
            let folders
            try {
                folders = this.favoriteFolders(document)
            } finally {
                document.dispose()
            }
            if (comicId === undefined || comicId === null || comicId === '') {
                return { folders: folders, favorited: [] }
            }

            let popup = new HtmlDocument(await this.getPage(`${this.baseUrl}/users-addfav-id-${comicId}.html`, { 'cache-time': 'no' }))
            try {
                this.checkFavoriteSession(popup)
                if (popup.querySelector('form select[name="favc_id"]')) {
                    return { folders: folders, favorited: [] }
                }
                let notice = popup.querySelector('div.box_container')
                if (!notice || !/已[經经]收藏/.test(notice.text)) {
                    throw 'Invalid favorite status response'
                }
                return { folders: folders, favorited: ['0'] }
            } finally {
                popup.dispose()
            }
        },
        /**
         * add a folder
         * @param name {string}
         * @returns {Promise<any>} - return any value to indicate success
         */
        addFolder: async (name) => {
            let res = await Network.post(`${this.baseUrl}/users-favc_save-id.html`, {
                'content-type': 'application/x-www-form-urlencoded'
            }, `favc_name=${encodeURIComponent(name)}`)
            if (res.status !== 200) {
                throw 'Add failed'
            }
            return 'ok'
        },
        /**
         * delete a folder
         * @param folderId {string}
         * @returns {Promise<void>} - return any value to indicate success
         */
        deleteFolder: async (folderId) => {
            if (!folderId || String(folderId) === '0') {
                throw 'Cannot delete the All collection view'
            }
            let res = await Network.get(`${this.baseUrl}/users-favclass_del-id-${folderId}.html?ajax=true&_t=${randomDouble()}`, { 'cache-time': 'no' })
            if (res.status !== 200) {
                throw 'Delete failed'
            }
            return 'ok'
        },
        /**
         * load comics in a folder
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * @param page {number}
         * @param folder {string?} - folder id, null for non-multi-folder
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        loadComics: async (page, folder) => {
            let url = `${this.baseUrl}/users-users_fav-page-${page}-c-${folder || '0'}.html`
            let document = new HtmlDocument(await this.getPage(url, { 'cache-time': 'no' }))
            try {
                this.checkFavoriteSession(document)
                let comicBlocks = document.querySelectorAll("div.asTB")
                if (!comicBlocks.length) this.favoriteFolders(document)
                let comics = comicBlocks.map((comic) => {
                    let cover = comic.querySelector('div.asTBcell.thumb img')
                    let title = comic.querySelector('div.box_cel.u_listcon > p.l_title > a')
                    let id = (title && title.attributes.href || '').match(/-aid-(\d+)/)
                    let remove = comic.querySelector('div.box_cel.u_listcon > p.alopt > a')
                    let favoriteId = remove && ((remove.attributes.onclick || '') + ' ' + (remove.attributes.href || '')).match(/fav_del-id-(\d+)/)
                    if (!cover || !title || !title.text.trim() || !id || !favoriteId) {
                        throw 'Invalid favorite comic row'
                    }
                    let time = comic.querySelector('div.box_cel.u_listcon > p.l_catg > span')
                    let metadata = comic.querySelector('div.box_cel.u_listcon > p.l_detla')
                    let info = metadata ? metadata.text.trim() : ''
                    let pages = info.match(/[頁页][數数]\s*[：:]\s*(\d+)/)
                    return new Comic({
                        id: id[1],
                        title: title.text.trim(),
                        subtitle: time ? time.text.replaceAll('創建時間：', '').trim() : '',
                        cover: this.absoluteUrl(cover.attributes.src),
                        description: info,
                        maxPage: pages ? Number(pages[1]) : undefined,
                        favoriteId: favoriteId[1],
                    })
                })
                let pages = this.maxPage(document, Math.max(page, 1))
                return {
                    comics: comics,
                    maxPage: pages,
                }
            } finally {
                document.dispose()
            }
        }
    }

    /// single comic related
    comic = {
        /**
         * load comic info
         * @param id {string}
         * @returns {Promise<ComicDetails>}
         */
        loadInfo: async (id) => {
            // Force a stable chapter order/layout instead of using the website's saved preference.
            let document = new HtmlDocument(await this.getPage(`${this.baseUrl}/photos-index-page-1-aid-${id}.html?order=asc&mode=list`))
            try {
                let title = document.querySelector("div.userwrap > h2")
                let cover = document.querySelector("div.userwrap > div.asTB > div.asTBcell.uwthumb > img")
                if (!title || !cover) throw 'Invalid comic detail page'
                let labels = {}
                for (let e of document.querySelectorAll("div.asTBcell.uwconn > label")) {
                    let match = e.text.match(/^\s*([^：:]+)[：:]\s*(.*)$/)
                    if (match) labels[match[1].trim()] = match[2].trim()
                }
                let isSeries = document.querySelector("#sr_pub") !== null
                let chapters
                if (isSeries) {
                    chapters = this.chapterLinks(document)
                    let collection = document.querySelector("#sr_pub")
                    let total = Number(collection.attributes['data-total'])
                    let perPage = Number(collection.attributes['data-per'])
                    let template = collection.attributes['data-pageurl'] || ''
                    if (total > 0 && !chapters.size) throw 'Incomplete collection chapter list'

                    if (total > chapters.size && perPage > 0 && /(?:\[#page#\]|%5b%23page%23%5d)/i.test(template)) {
                        for (let page = 2; page <= Math.ceil(total / perPage); page++) {
                            let link = template.replace(/\[#page#\]|%5b%23page%23%5d/ig, String(page))
                            let more = new HtmlDocument(await this.getPage(this.absoluteUrl(link)))
                            try {
                                for (let [key, value] of this.chapterLinks(more)) chapters.set(key, value)
                            } finally {
                                more.dispose()
                            }
                        }
                    } else if (document.querySelector("div.f_left.paginator a[href]")) {
                        let page = 1
                        let maxPage = this.maxPage(document, 1)
                        while (page < maxPage) {
                            page++
                            let more = new HtmlDocument(await this.getPage(`${this.baseUrl}/photos-index-page-${page}-aid-${id}.html?order=asc&mode=list`))
                            try {
                                for (let [key, value] of this.chapterLinks(more)) chapters.set(key, value)
                                maxPage = Math.max(maxPage, this.maxPage(more, maxPage))
                            } finally {
                                more.dispose()
                            }
                        }
                    }
                    if (chapters.size === 0) throw 'Invalid chapter directory'
                }
                let tags = new Map()
                if (isSeries && labels['章節']) tags.set('章節', [labels['章節']])
                if (!isSeries && labels['頁數']) tags.set('頁數', [labels['頁數']])
                if (labels['分類']) tags.set('分類', [labels['分類']])
                let tagList = document.querySelectorAll("div.asTBcell.uwconn a.tagshow").filter((e) =>
                    !e.attributes['data-chid'] && !/-aid-\d+/.test(e.attributes.href || '')
                ).map((e) => e.text.trim()).filter(Boolean)
                if (tagList.length > 0) {
                    tags.set("標籤", tagList)
                }
                let description = document.querySelector("div.asTBcell.uwconn > p")
                let uploader = document.querySelector("div.asTBcell.uwuinfo > a > p")

                return new ComicDetails({
                    id: id,
                    title: title.text.trim(),
                    cover: this.absoluteUrl(cover.attributes["src"]),
                    chapters: chapters,
                    tags: tags,
                    description: description ? description.text.trim() : '',
                    uploader: uploader ? uploader.text.trim() : '',
                    url: `${this.baseUrl}/photos-index-page-1-aid-${id}.html`,
                })
            } finally {
                document.dispose()
            }
        },
        /**
         * [Optional] load thumbnails of a comic
         * @param id {string}
         * @param next {string | null | undefined} - next page token, null for first page
         * @returns {Promise<{thumbnails: string[], next: string?}>} - `next` is next page token, null for no more
         */
        loadThumbnails: async (id, next) => {
            let target = String(id), page = 1
            if (next) {
                let token = String(next).match(/^(\d+):(\d+)$/)
                if (token) {
                    target = token[1]
                    page = Number(token[2])
                } else if (/^\d+$/.test(String(next))) {
                    page = Number(next)
                } else {
                    throw 'Invalid thumbnail page token'
                }
            }
            let document = new HtmlDocument(await this.getPage(`${this.baseUrl}/photos-index-page-${page}-aid-${target}.html`))
            try {
                let thumbnails = document.querySelectorAll("div.pic_box.tb > a > img").map((e) =>
                    this.absoluteUrl(e.attributes["src"])
                )
                if (!thumbnails.length) {
                    if (document.querySelector("#sr_pub") && page === 1) {
                        let firstChapter = this.chapterLinks(document).keys().next().value
                        if (firstChapter && firstChapter !== target) {
                            return await this.comic.loadThumbnails(firstChapter, null)
                        }
                        return { thumbnails: [], next: null }
                    }
                    let firstChapter = this.chapterLinks(document).keys().next().value
                    if (firstChapter && firstChapter !== target && page === 1) {
                        return await this.comic.loadThumbnails(firstChapter, null)
                    }
                    throw 'No thumbnails found on comic page'
                }
                let maxPage = this.maxPage(document, page)
                return {
                    thumbnails: thumbnails,
                    next: page < maxPage ? `${target}:${page + 1}` : null,
                }
            } finally {
                document.dispose()
            }
        },
        /**
         * load images of a chapter
         * @param comicId {string}
         * @param epId {string?}
         * @returns {Promise<{images: string[]}>}
         */
        loadEp: async (comicId, epId) => {
            let target = epId || comicId
            let body = await this.getPage(`${this.baseUrl}/photos-gallery-aid-${target}.html`)
            // Decode only string literals. Never execute the site's JavaScript.
            let parseString = (value) => JSON.parse(value.replace(/[\u0000-\u001f]/g,
                (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')))
            let lines = Array.from(body.matchAll(/document\.writeln\(("(?:\\.|[^"\\])*")\);/g))
            if (lines.length) body = lines.map((m) => parseString(m[1])).join('\n')
            let list = body.match(/\bimglist\s*=\s*(\[[\s\S]*?\]);/)
            if (list) {
                let host = body.match(/\bfast_img_host\s*=\s*("(?:\\.|[^"\\])*")/)
                host = host ? parseString(host[1]) : ''
                let images = []
                for (let m of list[1].matchAll(/\burl\s*:\s*(fast_img_host\s*\+\s*)?("(?:\\.|[^"\\])*")/g)) {
                    let value = parseString(m[2])
                    if (value.replace(/[?#].*$/, '') === '/themes/weitu/images/bg/shoucang.jpg') continue
                    images.push(this.absoluteUrl((m[1] ? host : '') + value))
                }
                if (!images.length) throw 'No reading images found in gallery'
                return { images: images }
            }
            const regex = RegExp(String.raw`//[^"]+/[^"]+\.[^"]+`, 'g')
            const matches = Array.from(body.matchAll(regex))
            const images = matches
                .map((e) => e[0].substring(0, e[0].length - 1))
                .filter((u) => !u.includes('/themes/weitu/images/bg/shoucang.jpg'))
                .map((u) => this.absoluteUrl(u))
            if (!images.length) throw 'No reading images found in gallery'
            return { images: images }
        },
        /**
         * [Optional] Handle tag click event
         * @param namespace {string}
         * @param tag {string}
         * @returns {{action: string, keyword: string, param: string?}}
         */
        onClickTag: (namespace, tag) => {
            return {
                action: 'search',
                keyword: tag,
            }
        },
    }

    get settings() {
        // Venera reads settings once, before init. Keep persisted choices stable.
        let domainOptions = [
            { value: '0', text: 'Custom Domain' },
            { value: '1', text: 'Domain 1' },
            { value: '2', text: 'Domain 2' },
            { value: '3', text: 'Domain 3' },
            { value: '4', text: 'Domain 4' },
        ]

        return {
            refreshDomains: {
                title: "Refresh Domain List",
                type: "callback",
                buttonText: "Refresh",
                callback: () => this.refreshDomains(true)
            },
            refreshDomainsOnStart: {
                title: "Refresh Domain List on Startup",
                type: "switch",
                default: true,
            },
            domainSelection: {
                title: "Domain Selection",
                type: "select",
                options: domainOptions,
                default: "1",
            },
            domain0: {
                title: "Custom Domain",
                type: "input",
                validator: String.raw`^(?!:\/\/)(?=.{1,253})([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$`,
                default: 'www.wnacg.com',
            },
        }
    }

    translation = {
        'zh_CN': {
            'All': '全部',
            'All is a collection view; select a specific favorite folder': '全部是汇总视图，请选择具体收藏夹',
            'Cannot delete the All collection view': '不能删除全部收藏汇总视图',
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '启动时刷新域名列表',
            'Domain Selection': '域名选择',
            'Custom Domain': '自定义域名',
            'Custom domain is not set': '未设置自定义域名',
            'Selected domain is unavailable': '所选域名不可用，请先刷新域名列表',
            'Day': '日',
            'Week': '周',
            'Month': '月',
        },
        'zh_TW': {
            'All': '全部',
            'All is a collection view; select a specific favorite folder': '全部是彙總檢視，請選擇具體收藏夾',
            'Cannot delete the All collection view': '不能刪除全部收藏彙總檢視',
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '啟動時刷新域名列表',
            'Domain Selection': '域名選擇',
            'Custom Domain': '自定義域名',
            'Custom domain is not set': '未設置自定義域名',
            'Selected domain is unavailable': '所選域名不可用，請先刷新域名列表',
            'Day': '日',
            'Week': '周',
            'Month': '月',
        },
    }
}
