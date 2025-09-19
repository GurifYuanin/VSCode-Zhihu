import { Cookie } from "tough-cookie";

const COOKIE = {
    raw: "",
    parsed: {},
};

export function getCookie( key?: string ) {
    if ( key ) {
        return COOKIE.parsed[key];
    }

    return COOKIE.raw;
}

export function setCookie( cookie: string ) {
    COOKIE.raw = cookie;
    const cookies = cookie.split( ";" ).map( str => {
        return Cookie.parse( str );
    } );
    for ( const { key, value } of cookies ) {
        COOKIE.parsed[key] = value;
    }
}

export function removeCookie( key?: string ) {
    if ( key ) {
        delete COOKIE.parsed[key];
        let cookie = "";
        for ( const key in COOKIE.parsed ) {
            cookie += `${key}=${COOKIE.parsed[key]};`;
        }
        COOKIE.raw = cookie;
    } else {
        COOKIE.raw = "";
        COOKIE.parsed = {};
    }
}
