import { Boom } from '@hapi/boom';
import { getBinaryNodeChild, S_WHATSAPP_NET } from '../WABinary/index.js';

const wMexQuery = (variables, queryId, query, generateMessageTag) => {
    return query({
        tag: 'iq',
        attrs: {
            id: generateMessageTag(),
            type: 'get',
            to: S_WHATSAPP_NET,
            xmlns: 'w:mex'
        },
        content: [
            {
                tag: 'query',
                attrs: { query_id: queryId },
                content: Buffer.from(JSON.stringify({ variables }), 'utf-8')
            }
        ]
    });
};

export const executeWMexQuery = async (variables, queryId, dataPath, query, generateMessageTag) => {
    const result = await wMexQuery(variables, queryId, query, generateMessageTag);
    const child = getBinaryNodeChild(result, 'result');
    
    if (child?.content) {
        let data;
        try {
            // 1. සම්පූර්ණ Buffer එකම String එකක් කරගන්නවා
            let rawString = child.content.toString('utf-8');

            // 2. ඒකේ { වලින් පටන් ගන්න තැන හොයනවා
            const startIdx = rawString.indexOf('{');
            // 3. ඒකේ } වලින් ඉවර වෙන තැන හොයනවා
            const endIdx = rawString.lastIndexOf('}');

            let jsonString = "";
            if (startIdx !== -1 && endIdx !== -1) {
                // 4. { සහ } අතර තියෙන කොටස විතරක් කපා ගන්නවා
                jsonString = rawString.substring(startIdx, endIdx + 1);
            } else {
                // මොකක් හරි හේතුවකට { හෝ } නැත්නම් මුළු string එකම ගන්නවා
                jsonString = rawString;
            }

            data = JSON.parse(jsonString);

        } catch (parseError) {
            throw new Boom(`Failed to parse WhatsApp response: ${parseError.message}`, { 
                statusCode: 500, 
                data: child.content 
            });
        }

        // 🔥 5. දත්ත ටික අරගෙන වැඩේ කරගන්න
        if (data.errors && data.errors.length > 0) {
            const errorMessages = data.errors.map((err) => err.message || 'Unknown error').join(', ');
            const firstError = data.errors[0];
            const errorCode = firstError.extensions?.error_code || 400;
            throw new Boom(`GraphQL server error: ${errorMessages}`, { statusCode: errorCode, data: firstError });
        }
        
        const response = dataPath ? data?.data?.[dataPath] : data?.data;
        if (typeof response !== 'undefined') {
            return response;
        }
    }

    const action = (dataPath || '').startsWith('xwa2_')
        ? dataPath.substring(5).replace(/_/g, ' ')
        : dataPath?.replace(/_/g, ' ');
    throw new Boom(`Failed to ${action}, unexpected response structure.`, { statusCode: 400, data: result });
};
