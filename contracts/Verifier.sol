// SPDX-License-Identifier: GPL-3.0
/*
    Copyright 2021 0KIMS association.

    This file is generated with [snarkJS](https://github.com/iden3/snarkjs).

    snarkJS is a free software: you can redistribute it and/or modify it
    under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    snarkJS is distributed in the hope that it will be useful, but WITHOUT
    ANY WARRANTY; without even the implied warranty of MERCHANTABILITY
    or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
    License for more details.

    You should have received a copy of the GNU General Public License
    along with snarkJS. If not, see <https://www.gnu.org/licenses/>.
*/

pragma solidity >=0.7.0 <0.9.0;

contract Groth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 6054090115535826183773611057304019267015064001912973011044473189701917834449;
    uint256 constant alphay  = 13493640128920722549746413395515675804032763645593339646951707161650907824048;
    uint256 constant betax1  = 8328685998421284407116220344134733359988912399306500006059570556387173992843;
    uint256 constant betax2  = 5730107709478217468408807982644197300361200790511965188742483420174817106984;
    uint256 constant betay1  = 8743201484368879083196463458884636943711440075300531096434075887228115681546;
    uint256 constant betay2  = 3296360950134756088840791335783741208138397045048801701108757193569103728222;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 9310626836971907604371166689859704755570030653935802900133683139367953117305;
    uint256 constant deltax2 = 21244298754250575705041622523571277760298045832772145517753890894305601618167;
    uint256 constant deltay1 = 19353010605587344710019903151857529077839591775280106167183629249782354754367;
    uint256 constant deltay2 = 11470737381774843961542021296958924796480097638926775177683119454048323173714;

    
    uint256 constant IC0x = 20528955669415011605473245861801664531556975095985028520204575117240550457752;
    uint256 constant IC0y = 1944193705933425751841120472146866972688808377896274444015430226186268883911;
    
    uint256 constant IC1x = 17222259952122165957271253570090498490257547845046492098044125403614388271201;
    uint256 constant IC1y = 14269278186189511780787862865576967575858255213526142326019039412598777998529;
    
    uint256 constant IC2x = 21010859949676659124562130841714482034109880853376073566455854602836540844746;
    uint256 constant IC2y = 10772259257651292916992825963910006882756086517293729905438121710129662583821;
    
    uint256 constant IC3x = 15915782591734839232108908890327454784369545749200631547677322154523172379650;
    uint256 constant IC3y = 5158931773022886840531435839314362265009958028856228846808093456266920259678;
    
    uint256 constant IC4x = 11219544694622935062712318046862281694192243668606720532246762511780127052397;
    uint256 constant IC4y = 11595643343193595575272014940986242882662894332216795398583517105605066030359;
    
    uint256 constant IC5x = 17246542417327094788583560062161240644961796991879715320945171957898532015839;
    uint256 constant IC5y = 11898957733285559184440392269899535543175382258987092022352979770318656527057;
    
    uint256 constant IC6x = 14813761465121414849061447481546397248435568287153823601658316020408010201644;
    uint256 constant IC6y = 15151910136187812446152014810553222543940136169591588255486530433878519778606;
    
    uint256 constant IC7x = 9526931646496830016985127374479915317838645263707879646456252756471882881916;
    uint256 constant IC7y = 2779960997546282269012166305268853654138887340810902922817044962268403621167;
    
    uint256 constant IC8x = 4721489778922561192835702376207166413144308719032744835257610639752713859423;
    uint256 constant IC8y = 11596888867656828124929245571637816403575557727643974317170623910757981395576;
    
    uint256 constant IC9x = 1131677824844712482927117071309238761976929226300477177483658602470478760343;
    uint256 constant IC9y = 2732351905661128854581832240158516290005753400944144363942490078274259365850;
    
    uint256 constant IC10x = 8101971240836169509042671853106359126559544456845995147427602569503788645806;
    uint256 constant IC10y = 4648354959352454380445347326601238547539975151651617662416289924199294547316;
    
    uint256 constant IC11x = 1448045016896369747337558467002704646659023055576649751940237422972279307557;
    uint256 constant IC11y = 5697784348710346817773826116467944433247782517107878189004651371287793991053;
    
    uint256 constant IC12x = 17364007889859283354600814787101119399141308845046405935123355685819035564157;
    uint256 constant IC12y = 1070841938078592160951866600047911005337296573701747110993619954956034860754;
    
    uint256 constant IC13x = 19154135952541911365906882114283275954951842520159471388981523679077193464752;
    uint256 constant IC13y = 16527494410149967177946933678510161529413283371644721209732410664689742195767;
    
    uint256 constant IC14x = 9344226444362451866720698817513239864948262516664114582986893998931778074572;
    uint256 constant IC14y = 3644046005383424441186269262577713023796663241413240169510185390857731290231;
    
    uint256 constant IC15x = 10281106039917321846157047830290499652339694106611885376340521863188009282028;
    uint256 constant IC15y = 3694239725228091949654833966665846668757360351817284751298649192150776374604;
    
    uint256 constant IC16x = 12356879020397700146080625330385915090863453163120813342260612193618333030690;
    uint256 constant IC16y = 7892304510635508245711589987266998732377021114889447662071697018093649101529;
    
    uint256 constant IC17x = 21587628684209886982673118741327589040292600865645761973412166320865077379351;
    uint256 constant IC17y = 20388556471827319494371328525616384209770033357970778713182766812560115686706;
    
    uint256 constant IC18x = 20896151215992239506986771730529799733171686903589693772175153241631481004980;
    uint256 constant IC18y = 14386397160284597461470501162315485588181458434466666294831370897968888093308;
    
    uint256 constant IC19x = 13746535971124177569022659095179384335006343858547135260621050648814405899360;
    uint256 constant IC19y = 6765014729657443362872567506416450989345424934587424922891946855905758142127;
    
    uint256 constant IC20x = 3484354384880744871166002504441210221867313505597252453850982671281611933308;
    uint256 constant IC20y = 5620393938798693037000595437139399067700215932229444330168018420296901588134;
    
    uint256 constant IC21x = 14554455530571357121310244726710268249787702074137880011706289565342555278913;
    uint256 constant IC21y = 14544282087590144602229252370634024279233330629189736491924455191390767061110;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[21] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }
