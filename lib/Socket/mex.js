import { Boom } from '@hapi/boom';
import { getBinaryNodeChild, S_WHATSAPP_NET } from '../WABinary/index.js';
import { inflateSync } from 'zlib'; // 🔥 Compress කරපු දත්ත විවෘත කරන්න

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
            // 🔥 1. Buffer එක String එකක් බවට හරවන්න
            const contentStr = child.content.toString('utf-8');

            // 🔥 2. ඒක JSON එකක්ද කියලා බලන්න
            if (contentStr.trim().startsWith('{') || contentStr.trim().startsWith('[')) {
                data = JSON.parse(contentStr);
            } else {
                // 🔥 3. JSON නෙවෙයි නම්, ඒක Compress කරපු එකක් (zlib) වෙන්න පුළුවන්
                const decompressed = inflateSync(child.content);
                data = JSON.parse(decompressed.toString('utf-8'));
            }
        } catch (parseError) {
            // ඒකත් බැරි වුනොත් පැහැදිලි error එකක් දෙන්න
            throw new Boom(`Failed to parse WhatsApp response: ${parseError.message}`, { 
                statusCode: 500, 
                data: child.content 
            });
        }

        // 🔥 4. දැන් දත්ත ටික අරගෙන වැඩේ කරගන්න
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
