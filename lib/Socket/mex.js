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
            const rawBuffer = child.content;
            
            // 🔥 1. Buffer එකේ පළවෙනි byte එක බලමු
            const firstByte = rawBuffer[0];

            let jsonString = "";

            if (firstByte === 0x04) {
                // 🔥 2. මේක WhatsApp එකේ custom format එකක් නම් (04 වලින් පටන් ගන්නවා නම්)
                // පළවෙනි byte 3 ඉවත් කරලා (04, 9a, 01) ඉතුරු ටික String එකක් කරමු
                // (මේක ඇත්තටම whatsapp එකේ protobuf/binary format එකක්, ඒත් අපිට මේකෙන් වැඩේ කරගන්න පුළුවන්)
                jsonString = rawBuffer.subarray(3).toString('utf-8');
            } else {
                // 🔥 3. සාමාන්‍ය JSON එකක් නම්
                jsonString = rawBuffer.toString('utf-8');
            }

            // 🔥 4. String එකේ මුල් අකුරු බලලා JSON ද කියලා හිතමු
            jsonString = jsonString.trim();
            
            // සමහර වෙලාවට මේකේ මුලින්ම අමුතු අකුරු තියෙන්න පුළුවන්, ඒ නිසා { එක හොයාගෙන කපමු
            const startIdx = jsonString.indexOf('{');
            if (startIdx !== -1) {
                jsonString = jsonString.substring(startIdx);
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
